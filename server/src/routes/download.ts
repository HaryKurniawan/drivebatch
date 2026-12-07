import fs from 'node:fs';
import { Router } from 'express';
import { downloadManager } from '../modules/downloadManager.js';
import { isValidDriveId, sanitizeFileName, validateGoogleDriveUrl } from '../modules/fileValidator.js';
import { parseGoogleDriveUrl } from '../modules/googleDriveParser.js';
import { progressTracker } from '../modules/progressTracker.js';
import { getSessionSettings, RequestWithSession } from '../modules/sessionStore.js';
import { DownloadItemInput } from '../types.js';

export const downloadRouter = Router();

downloadRouter.post('/start', async (req, res) => {
  const { sessionId } = req as RequestWithSession;
  const { items } = req.body as { items?: DownloadItemInput[] };

  if (!Array.isArray(items) || items.length === 0) {
    res.status(400).json({ error: 'Pilih minimal satu file untuk diunduh.' });
    return;
  }
  if (items.length > 500) {
    res.status(400).json({ error: 'Maksimal 500 file dalam satu batch download.' });
    return;
  }

  const sanitizedItems: DownloadItemInput[] = [];
  for (const item of items) {
    const check = validateGoogleDriveUrl(item.url);
    const parsed = parseGoogleDriveUrl(item.url);
    if (!check.valid || !parsed || !isValidDriveId(item.driveId || parsed.driveId)) {
      res.status(400).json({
        error: `URL atau ID Google Drive tidak valid atau diblokir: ${item.url}`,
      });
      return;
    }
    if (parsed.kind === 'drive_folder') {
      res.status(400).json({
        error: 'Folder harus diekspansi menjadi daftar file sebelum diunduh.',
      });
      return;
    }

    sanitizedItems.push({
      id: String(item.id || `${parsed.kind}:${parsed.driveId}`),
      driveId: item.driveId || parsed.driveId,
      kind: item.kind || parsed.kind,
      url: parsed.canonicalUrl,
      fileName: item.fileName ? sanitizeFileName(item.fileName) : null,
      mimeType: item.mimeType || null,
      fileSize: typeof item.fileSize === 'number' ? item.fileSize : null,
      exportFormat: item.exportFormat,
      relativePath: item.relativePath,
    });
  }

  const settings = getSessionSettings(sessionId);
  const job = await downloadManager.startJob(sanitizedItems, sessionId, settings);
  res.json({ job: progressTracker.serializeSafeJob(job) });
});

downloadRouter.get('/progress/:jobId', (req, res) => {
  const { jobId } = req.params;
  const job = downloadManager.getJob(jobId);
  if (!job) {
    res.status(404).json({ error: 'Download job tidak ditemukan.' });
    return;
  }

  progressTracker.subscribe(jobId, res, progressTracker.serializeSafeJob(job) as any);
});

downloadRouter.get('/job/:jobId', (req, res) => {
  const job = downloadManager.getJob(req.params.jobId);
  if (!job) {
    res.status(404).json({ error: 'Download job tidak ditemukan.' });
    return;
  }
  res.json({ job: progressTracker.serializeSafeJob(job) });
});

downloadRouter.get('/jobs', (_req, res) => {
  const jobs = downloadManager.getAllJobs().map((j) => progressTracker.serializeSafeJob(j));
  res.json({ jobs });
});

downloadRouter.post('/cancel/:jobId', (req, res) => {
  const { jobId } = req.params;
  const { itemId } = (req.body || {}) as { itemId?: string };

  if (itemId) {
    const ok = downloadManager.cancelItem(jobId, itemId);
    if (!ok) {
      res.status(404).json({ error: 'Item download tidak ditemukan atau sudah selesai.' });
      return;
    }
    res.json({ ok: true });
    return;
  }

  const ok = downloadManager.cancelJob(jobId);
  if (!ok) {
    res.status(404).json({ error: 'Download job tidak ditemukan.' });
    return;
  }
  res.json({ ok: true });
});

downloadRouter.post('/retry/:jobId/:itemId', async (req, res) => {
  const { jobId, itemId } = req.params;
  const ok = await downloadManager.retryItem(jobId, itemId);
  if (!ok) {
    res.status(404).json({ error: 'Item tidak dapat diulang atau tidak ditemukan.' });
    return;
  }
  res.json({ ok: true });
});

downloadRouter.get('/zip/:jobId', (req, res) => {
  const job = downloadManager.getJob(req.params.jobId);
  if (!job || job.zipStatus !== 'ready' || !job.zipPath || !fs.existsSync(job.zipPath)) {
    res.status(404).json({ error: 'File ZIP belum siap atau sudah kedaluwarsa.' });
    return;
  }

  const fileName = sanitizeFileName(job.zipFileName || `DriveBatch_${job.jobId.slice(0, 8)}.zip`);
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
  if (job.zipSize) {
    res.setHeader('Content-Length', String(job.zipSize));
  }

  const stream = fs.createReadStream(job.zipPath);
  stream.on('error', () => {
    if (!res.headersSent) {
      res.status(500).json({ error: 'Gagal membaca file ZIP.' });
    }
  });
  stream.pipe(res);
});

downloadRouter.get('/file/:fileId', (req, res) => {
  const fileId = decodeURIComponent(req.params.fileId);
  const entry = downloadManager.getDownloadableFile(fileId);
  if (!entry || !fs.existsSync(entry.localPath)) {
    res.status(404).json({ error: 'File tidak ditemukan atau sudah kedaluwarsa.' });
    return;
  }

  const safeName = sanitizeFileName(entry.fileName);
  res.setHeader('Content-Type', entry.mimeType || 'application/octet-stream');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${safeName}"; filename*=UTF-8''${encodeURIComponent(safeName)}`
  );

  const stream = fs.createReadStream(entry.localPath);
  stream.on('error', () => {
    if (!res.headersSent) {
      res.status(500).json({ error: 'Gagal membaca file unduhan.' });
    }
  });
  stream.pipe(res);
});
