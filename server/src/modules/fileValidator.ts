import path from 'node:path';
import fs from 'node:fs/promises';
import net from 'node:net';
import { config } from '../config.js';

const DRIVE_ID_REGEX = /^[a-zA-Z0-9_-]{10,128}$/;

/**
 * Validates that a URL strictly points to an allowed public Google Drive/Docs host
 * and does not contain SSRF vectors (IPs, localhost, credentials, or unusual ports).
 */
export function validateGoogleDriveUrl(rawUrl: string): { valid: boolean; url?: URL; reason?: string } {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { valid: false, reason: 'Unsupported URL protocol' };
    }
    if (parsed.username || parsed.password) {
      return { valid: false, reason: 'URL credentials are not allowed' };
    }
    if (parsed.port && parsed.port !== '443' && parsed.port !== '80') {
      return { valid: false, reason: 'Non-standard ports are blocked' };
    }

    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || net.isIP(host) !== 0) {
      return { valid: false, reason: 'Localhost and IP hosts are blocked' };
    }

    const isAllowedExact = config.allowedGoogleHosts.has(host);
    const isGoogleUserContent = /^[a-z0-9-]+\.googleusercontent\.com$/.test(host);
    if (!isAllowedExact && !isGoogleUserContent) {
      return { valid: false, reason: `Host ${host} is outside Google Drive allowlist` };
    }

    return { valid: true, url: parsed };
  } catch {
    return { valid: false, reason: 'Malformed URL' };
  }
}

export function isValidDriveId(id: string): boolean {
  return DRIVE_ID_REGEX.test(id);
}

/**
 * Checks if an uploaded file is a genuine PDF via extension/MIME and magic header (%PDF-).
 */
export async function validateUploadedPdf(filePath: string, mimeType: string): Promise<void> {
  if (mimeType && mimeType !== 'application/pdf' && mimeType !== 'application/octet-stream') {
    throw new Error('Invalid file type: only PDF files are accepted.');
  }
  const stat = await fs.stat(filePath);
  if (stat.size === 0) {
    throw new Error('Uploaded PDF file is empty.');
  }
  if (stat.size > config.maxPdfSizeBytes) {
    throw new Error(`PDF exceeds maximum size limit of ${Math.round(config.maxPdfSizeBytes / (1024 * 1024))} MB.`);
  }

  const handle = await fs.open(filePath, 'r');
  try {
    const header = Buffer.alloc(8);
    await handle.read(header, 0, 8, 0);
    const sig = header.toString('ascii');
    if (!sig.startsWith('%PDF-')) {
      throw new Error('Invalid PDF signature: file header does not start with %PDF-.');
    }
  } finally {
    await handle.close();
  }
}

/**
 * Sanitizes filenames to prevent path traversal and invalid OS characters.
 */
export function sanitizeFileName(name: string, fallback = 'untitled'): string {
  const base = path.basename(name).replace(/[\x00-\x1f<>:"/\\|?*]+/g, '_').trim();
  const cleaned = base.replace(/^\.+/, '').trim();
  if (!cleaned) {
    return fallback;
  }
  return cleaned.slice(0, 180);
}

/**
 * Resolves a child path safely inside an expected root directory.
 */
export function resolveSafePath(rootDir: string, ...segments: string[]): string {
  const resolvedRoot = path.resolve(rootDir);
  const target = path.resolve(resolvedRoot, ...segments);
  if (target !== resolvedRoot && !target.startsWith(resolvedRoot + path.sep)) {
    throw new Error('Path traversal attempt blocked');
  }
  return target;
}
