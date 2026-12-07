import fsp from 'node:fs/promises';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { v4 as uuidv4 } from 'uuid';
import { config } from '../config.js';
import { sanitizeFileName, validateUploadedPdf } from '../modules/fileValidator.js';
import { extractLinksFromPdf } from '../modules/pdfExtractor.js';
import { downloadManager } from '../modules/downloadManager.js';
import {
  getUploadedPdf,
  RequestWithSession,
  saveUploadedPdf,
} from '../modules/sessionStore.js';
import { PdfScanResult } from '../types.js';

export const pdfRouter = Router();

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, config.uploadDir);
  },
  filename: (_req, file, cb) => {
    const id = uuidv4();
    const safeExt = path.extname(file.originalname).toLowerCase() === '.pdf' ? '.pdf' : '.pdf';
    cb(null, `${id}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: config.maxPdfSizeBytes,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (
      ext !== '.pdf' &&
      file.mimetype !== 'application/pdf' &&
      file.mimetype !== 'application/octet-stream'
    ) {
      cb(new Error('Hanya file PDF (.pdf) yang diperbolehkan.'));
      return;
    }
    cb(null, true);
  },
});

pdfRouter.post('/upload', upload.single('pdf'), async (req, res) => {
  const { sessionId } = req as RequestWithSession;
  const file = req.file;
  if (!file) {
    res.status(400).json({ error: 'Tidak ada file PDF yang diunggah.' });
    return;
  }

  try {
    await validateUploadedPdf(file.path, file.mimetype);
    const pdfId = uuidv4();
    const cleanName = sanitizeFileName(file.originalname, 'document.pdf');

    saveUploadedPdf(
      {
        pdfId,
        originalName: cleanName,
        size: file.size,
        uploadedAt: new Date().toISOString(),
        filePath: file.path,
      },
      sessionId
    );

    downloadManager.recordActivity(
      'upload',
      `PDF diunggah: ${cleanName}`,
      `${(file.size / 1024).toFixed(1)} KB`
    );

    res.json({
      pdfId,
      fileName: cleanName,
      fileSize: file.size,
      uploadedAt: new Date().toISOString(),
    });
  } catch (err: any) {
    await fsp.unlink(file.path).catch(() => {});
    res.status(400).json({ error: err?.message || 'File PDF tidak valid.' });
  }
});

pdfRouter.post('/scan', async (req, res) => {
  const { sessionId } = req as RequestWithSession;
  const { pdfId } = req.body as { pdfId?: string };

  if (!pdfId || typeof pdfId !== 'string') {
    res.status(400).json({ error: 'Parameter pdfId wajib diisi.' });
    return;
  }

  const uploaded = getUploadedPdf(pdfId, sessionId);
  if (!uploaded) {
    res.status(404).json({ error: 'File PDF tidak ditemukan atau sesi kedaluwarsa.' });
    return;
  }

  try {
    const extraction = await extractLinksFromPdf(uploaded.filePath);

    downloadManager.stats.totalPdfsProcessed += 1;
    downloadManager.stats.totalLinksFound += extraction.links.length;
    downloadManager.recordActivity(
      'scan',
      `Scan selesai: ${uploaded.originalName}`,
      `${extraction.pageCount} halaman, ${extraction.links.length} tautan unik ditemukan`
    );

    const result: PdfScanResult = {
      pdfId: uploaded.pdfId,
      fileName: uploaded.originalName,
      fileSize: uploaded.size,
      pageCount: extraction.pageCount,
      scannedPages: extraction.pageCount,
      totalRawMatches: extraction.totalRawMatches,
      uniqueLinksCount: extraction.links.length,
      links: extraction.links,
      scanDurationMs: extraction.durationMs,
    };

    res.json(result);
  } catch (err: any) {
    res.status(500).json({
      error: err?.message || 'Gagal membaca atau mengekstrak tautan dari PDF.',
    });
  }
});
