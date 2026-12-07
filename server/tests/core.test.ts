import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { PDFDocument, PDFName, PDFString, StandardFonts } from 'pdf-lib';
import { extractLinksFromPdf } from '../src/modules/pdfExtractor.js';
import { parseGoogleDriveUrl, deduplicateLinks } from '../src/modules/googleDriveParser.js';
import {
  validateGoogleDriveUrl,
  validateUploadedPdf,
  sanitizeFileName,
} from '../src/modules/fileValidator.js';
import { generateJobZip } from '../src/modules/zipGenerator.js';
import { DownloadItemState } from '../src/types.js';

test('googleDriveParser parses all required Drive & Docs formats and deduplicates', () => {
  const urls = [
    'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz123456/view?usp=sharing',
    'https://drive.google.com/open?id=1AbCdEfGhIjKlMnOpQrStUvWxYz123456',
    'https://drive.google.com/uc?id=2BcDeFgHiJkLmNoPqRsTuVwXyZ123456&export=download',
    'https://drive.google.com/drive/folders/3CdEfGhIjKlMnOpQrStUvWxYz123456?usp=drive_link',
    'https://docs.google.com/document/d/4DeFgHiJkLmNoPqRsTuVwXyZ123456/edit',
    'https://docs.google.com/spreadsheets/d/5EfGhIjKlMnOpQrStUvWxYz123456/edit#gid=0',
    'https://docs.google.com/presentation/d/6FgHiJkLmNoPqRsTuVwXyZ123456/edit?slide=id.p1',
  ];

  const parsed = urls.map((u) => parseGoogleDriveUrl(u));
  assert.equal(parsed[0]?.kind, 'drive_file');
  assert.equal(parsed[1]?.kind, 'drive_file');
  assert.equal(parsed[0]?.driveId, parsed[1]?.driveId);
  assert.equal(parsed[2]?.kind, 'drive_file');
  assert.equal(parsed[3]?.kind, 'drive_folder');
  assert.equal(parsed[4]?.kind, 'google_doc');
  assert.equal(parsed[5]?.kind, 'google_sheet');
  assert.equal(parsed[6]?.kind, 'google_slide');

  const deduped = deduplicateLinks(
    urls.map((rawUrl, i) => ({ rawUrl, page: i + 1, sourceType: 'text' }))
  );
  // First two share the same driveId, so 7 -> 6 unique
  assert.equal(deduped.length, 6);
  assert.deepEqual(deduped[0].pages, [1, 2]);
});

test('fileValidator blocks SSRF, localhost, private IPs, and invalid PDFs', async () => {
  assert.equal(validateGoogleDriveUrl('http://127.0.0.1:3001/api/health').valid, false);
  assert.equal(validateGoogleDriveUrl('http://localhost/drive.google.com').valid, false);
  assert.equal(validateGoogleDriveUrl('http://169.254.169.254/latest/meta-data/').valid, false);
  assert.equal(validateGoogleDriveUrl('https://evil.example.com/drive.google.com/file/d/abc').valid, false);
  assert.equal(validateGoogleDriveUrl('https://user:pass@drive.google.com/file/d/123456789012').valid, false);
  assert.equal(validateGoogleDriveUrl('https://drive.google.com/file/d/123456789012/view').valid, true);

  assert.equal(sanitizeFileName('../../etc/passwd'), 'passwd');

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'drivebatch-test-'));
  try {
    const fakePdf = path.join(tmpDir, 'fake.pdf');
    await fs.writeFile(fakePdf, 'NOT A PDF CONTENT');
    await assert.rejects(() => validateUploadedPdf(fakePdf, 'application/pdf'), /%PDF-/);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('pdfExtractor extracts hyperlink annotations, visible text, and multiline wrapped URLs', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'drivebatch-pdf-'));
  const pdfPath = path.join(tmpDir, 'links.pdf');

  try {
    const pdfDoc = await PDFDocument.create();
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);

    // Page 1: visible single-line URL + wrapped multiline URL + hyperlink annotation
    const page1 = pdfDoc.addPage([600, 800]);
    page1.drawText('Link 1: https://drive.google.com/open?id=11111111111111111111', {
      x: 40,
      y: 740,
      size: 11,
      font,
    });

    // Simulate a URL wrapped across two lines
    page1.drawText('https://drive.google.com/file/d/2222222222', {
      x: 40,
      y: 700,
      size: 11,
      font,
    });
    page1.drawText('2222222222/view?usp=sharing', {
      x: 40,
      y: 684,
      size: 11,
      font,
    });

    // Clickable annotation whose visible text is NOT a URL
    page1.drawText('Download Dokumen Rahasia', { x: 40, y: 630, size: 12, font });
    const linkAnnot = pdfDoc.context.register(
      pdfDoc.context.obj({
        Type: 'Annot',
        Subtype: 'Link',
        Rect: [40, 625, 220, 645],
        Border: [0, 0, 0],
        A: {
          Type: 'Action',
          S: 'URI',
          URI: PDFString.of('https://docs.google.com/document/d/33333333333333333333/edit'),
        },
      })
    );
    page1.node.set(PDFName.of('Annots'), pdfDoc.context.obj([linkAnnot]));

    // Page 2: folder + sheet + slides
    const page2 = pdfDoc.addPage([600, 800]);
    page2.drawText('Folder: https://drive.google.com/drive/folders/44444444444444444444', {
      x: 40,
      y: 740,
      size: 11,
      font,
    });
    page2.drawText('Sheet: https://docs.google.com/spreadsheets/d/55555555555555555555/edit', {
      x: 40,
      y: 710,
      size: 11,
      font,
    });

    const bytes = await pdfDoc.save();
    await fs.writeFile(pdfPath, bytes);

    const extracted = await extractLinksFromPdf(pdfPath);
    assert.equal(extracted.pageCount, 2);

    const ids = extracted.links.map((l) => l.driveId).sort();
    assert.ok(ids.includes('11111111111111111111'), 'Should extract open?id URL');
    assert.ok(ids.includes('22222222222222222222'), 'Should stitch multiline wrapped URL');
    assert.ok(ids.includes('33333333333333333333'), 'Should extract PDF Link annotation URI');
    assert.ok(ids.includes('44444444444444444444'), 'Should extract Drive folder URL on page 2');
    assert.ok(ids.includes('55555555555555555555'), 'Should extract Google Sheet URL on page 2');
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('zipGenerator packages files into a valid ZIP and handles duplicate names', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'drivebatch-zip-'));
  try {
    const f1 = path.join(tmpDir, 'a.txt');
    const f2 = path.join(tmpDir, 'b.txt');
    await fs.writeFile(f1, 'Hello file 1');
    await fs.writeFile(f2, 'Hello file 2');

    const items: DownloadItemState[] = [
      {
        id: '1',
        driveId: 'id1_1234567890',
        kind: 'drive_file',
        url: 'https://drive.google.com/file/d/id1_1234567890/view',
        fileName: 'report.txt',
        savedFileName: 'report.txt',
        status: 'completed',
        bytesDownloaded: 12,
        totalBytes: 12,
        percent: 100,
        speedBps: 0,
        etaSeconds: 0,
        attempts: 1,
        localPath: f1,
      },
      {
        id: '2',
        driveId: 'id2_1234567890',
        kind: 'drive_file',
        url: 'https://drive.google.com/file/d/id2_1234567890/view',
        fileName: 'report.txt',
        savedFileName: 'report.txt',
        status: 'completed',
        bytesDownloaded: 12,
        totalBytes: 12,
        percent: 100,
        speedBps: 0,
        etaSeconds: 0,
        attempts: 1,
        localPath: f2,
      },
    ];

    const res = await generateJobZip(tmpDir, 'test-job-1234', items, 6);
    assert.equal(res.includedCount, 2);
    assert.ok(res.zipSize > 50);

    const zipBytes = await fs.readFile(res.zipPath);
    // ZIP magic header PK\x03\x04
    assert.equal(zipBytes[0], 0x50);
    assert.equal(zipBytes[1], 0x4b);
    const zipText = zipBytes.toString('latin1');
    assert.ok(zipText.includes('report.txt'));
    assert.ok(zipText.includes('report (1).txt'));
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
