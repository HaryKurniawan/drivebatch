import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import archiver from 'archiver';
import { DownloadItemState } from '../types.js';
import { sanitizeFileName, resolveSafePath } from './fileValidator.js';

export interface ZipGenerationResult {
  zipPath: string;
  zipFileName: string;
  zipSize: number;
  includedCount: number;
}

/**
 * Generates a unique archive entry name when duplicate filenames exist.
 */
function allocateUniqueEntryName(desiredRelativePath: string, usedNames: Set<string>): string {
  const normalized = desiredRelativePath
    .split(/[\\/]/)
    .filter(Boolean)
    .map((seg) => sanitizeFileName(seg))
    .join('/');

  const parsed = path.posix.parse(normalized || 'file');
  const dir = parsed.dir;
  const base = parsed.name || 'file';
  const ext = parsed.ext;

  let candidate = dir ? `${dir}/${base}${ext}` : `${base}${ext}`;
  let counter = 1;
  while (usedNames.has(candidate.toLowerCase())) {
    const numbered = `${base} (${counter})${ext}`;
    candidate = dir ? `${dir}/${numbered}` : numbered;
    counter++;
  }

  usedNames.add(candidate.toLowerCase());
  return candidate;
}

/**
 * Streams all successfully downloaded files into a single ZIP file on disk (low RAM usage).
 */
export async function generateJobZip(
  jobDir: string,
  jobId: string,
  completedItems: DownloadItemState[],
  compressionLevel: 0 | 6 | 9 = 6
): Promise<ZipGenerationResult> {
  if (completedItems.length === 0) {
    throw new Error('Tidak ada file yang berhasil diunduh untuk dikemas ke ZIP.');
  }

  const zipFileName = `DriveBatch_${jobId.slice(0, 8)}.zip`;
  const zipPath = resolveSafePath(jobDir, zipFileName);

  await fsp.mkdir(jobDir, { recursive: true });

  return new Promise<ZipGenerationResult>((resolve, reject) => {
    const output = fs.createWriteStream(zipPath);
    const archive = archiver('zip', {
      zlib: { level: compressionLevel },
    });

    let settled = false;
    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    output.on('close', async () => {
      if (settled) return;
      settled = true;
      try {
        const stat = await fsp.stat(zipPath);
        resolve({
          zipPath,
          zipFileName,
          zipSize: stat.size,
          includedCount: completedItems.length,
        });
      } catch (err: any) {
        reject(err);
      }
    });

    output.on('error', fail);
    archive.on('error', fail);
    archive.on('warning', (err) => {
      if (err.code !== 'ENOENT') {
        fail(err);
      }
    });

    archive.pipe(output);

    const usedNames = new Set<string>();
    let added = 0;

    for (const item of completedItems) {
      if (!item.localPath || !fs.existsSync(item.localPath)) {
        continue;
      }
      const preferredName = item.relativePath || item.savedFileName || item.fileName;
      const entryName = allocateUniqueEntryName(preferredName, usedNames);
      archive.file(item.localPath, { name: entryName });
      added++;
    }

    if (added === 0) {
      archive.abort();
      fail(new Error('File hasil unduhan tidak ditemukan di disk.'));
      return;
    }

    archive.finalize().catch(fail);
  });
}
