import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { config } from '../config.js';
import { AppSettings, UploadedPdfInfo } from '../types.js';

export const DEFAULT_SETTINGS: AppSettings = {
  maxConcurrentDownloads: config.defaultConcurrency,
  autoRetry: true,
  maxRetries: 2,
  exportFormats: {
    docs: 'docx',
    sheets: 'xlsx',
    slides: 'pptx',
  },
  zipCompressionLevel: 6,
  includeSubfolders: true,
  theme: 'dark',
};

const sessionSettingsMap = new Map<string, AppSettings>();
const uploadedPdfsMap = new Map<string, UploadedPdfInfo & { sessionId: string }>();

function signSessionId(sessionId: string): string {
  const sig = crypto
    .createHmac('sha256', config.sessionSecret)
    .update(sessionId)
    .digest('base64url');
  return `${sessionId}.${sig}`;
}

function verifySignedSessionCookie(raw?: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const idx = raw.lastIndexOf('.');
  if (idx <= 0) return null;
  const sessionId = raw.slice(0, idx);
  const sig = raw.slice(idx + 1);
  const expectedSig = crypto
    .createHmac('sha256', config.sessionSecret)
    .update(sessionId)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }
  return sessionId;
}

export interface RequestWithSession extends Request {
  sessionId: string;
}

export function sessionMiddleware(req: Request, res: Response, next: NextFunction): void {
  const rawCookie = req.cookies?.[config.cookieName];
  let sessionId = verifySignedSessionCookie(rawCookie);

  if (!sessionId) {
    sessionId = crypto.randomUUID();
    res.cookie(config.cookieName, signSessionId(sessionId), {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/',
    });
  }

  (req as RequestWithSession).sessionId = sessionId;
  next();
}

export function getSessionSettings(sessionId: string): AppSettings {
  const existing = sessionSettingsMap.get(sessionId);
  if (existing) return existing;
  const copy: AppSettings = {
    ...DEFAULT_SETTINGS,
    exportFormats: { ...DEFAULT_SETTINGS.exportFormats },
  };
  sessionSettingsMap.set(sessionId, copy);
  return copy;
}

export function updateSessionSettings(
  sessionId: string,
  patch: Partial<AppSettings>
): AppSettings {
  const current = getSessionSettings(sessionId);
  const updated: AppSettings = {
    ...current,
    maxConcurrentDownloads:
      typeof patch.maxConcurrentDownloads === 'number'
        ? Math.min(Math.max(Math.round(patch.maxConcurrentDownloads), 1), 6)
        : current.maxConcurrentDownloads,
    autoRetry: typeof patch.autoRetry === 'boolean' ? patch.autoRetry : current.autoRetry,
    maxRetries:
      typeof patch.maxRetries === 'number'
        ? Math.min(Math.max(Math.round(patch.maxRetries), 0), 5)
        : current.maxRetries,
    zipCompressionLevel:
      patch.zipCompressionLevel === 0 ||
      patch.zipCompressionLevel === 6 ||
      patch.zipCompressionLevel === 9
        ? patch.zipCompressionLevel
        : current.zipCompressionLevel,
    includeSubfolders:
      typeof patch.includeSubfolders === 'boolean'
        ? patch.includeSubfolders
        : current.includeSubfolders,
    theme: patch.theme === 'dark' || patch.theme === 'midnight' ? patch.theme : current.theme,
    exportFormats: {
      docs:
        patch.exportFormats?.docs === 'docx' || patch.exportFormats?.docs === 'pdf'
          ? patch.exportFormats.docs
          : current.exportFormats.docs,
      sheets:
        patch.exportFormats?.sheets === 'xlsx' || patch.exportFormats?.sheets === 'csv'
          ? patch.exportFormats.sheets
          : current.exportFormats.sheets,
      slides:
        patch.exportFormats?.slides === 'pptx' || patch.exportFormats?.slides === 'pdf'
          ? patch.exportFormats.slides
          : current.exportFormats.slides,
    },
  };
  sessionSettingsMap.set(sessionId, updated);
  return updated;
}

export function saveUploadedPdf(info: UploadedPdfInfo, sessionId: string): void {
  uploadedPdfsMap.set(info.pdfId, { ...info, sessionId });
}

export function getUploadedPdf(
  pdfId: string,
  sessionId: string
): (UploadedPdfInfo & { sessionId: string }) | undefined {
  const entry = uploadedPdfsMap.get(pdfId);
  if (!entry || entry.sessionId !== sessionId) {
    return undefined;
  }
  return entry;
}
