import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), '..', '.env') });

const TEMP_ROOT = path.resolve(process.cwd(), 'tmp_drivebatch');
const UPLOAD_DIR = path.join(TEMP_ROOT, 'uploads');
const JOBS_DIR = path.join(TEMP_ROOT, 'jobs');

for (const dir of [TEMP_ROOT, UPLOAD_DIR, JOBS_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

const sessionSecret =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

export const config = {
  port: Number(process.env.PORT || 3001),
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  tempRoot: TEMP_ROOT,
  uploadDir: UPLOAD_DIR,
  jobsDir: JOBS_DIR,
  maxPdfSizeBytes: Number(process.env.MAX_PDF_SIZE_MB || 50) * 1024 * 1024,
  tempRetentionMs: Number(process.env.TEMP_RETENTION_MINUTES || 120) * 60 * 1000,
  sessionSecret,
  cookieName: 'drivebatch_sid',
  google: {
    clientId: process.env.GOOGLE_CLIENT_ID || '',
    clientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
    redirectUri:
      process.env.GOOGLE_REDIRECT_URI || 'http://localhost:3001/api/auth/google/callback',
    apiKey: process.env.GOOGLE_API_KEY || '',
  },
  defaultConcurrency: Math.min(Math.max(Number(process.env.DEFAULT_CONCURRENCY || 3), 1), 6),
  allowedGoogleHosts: new Set([
    'drive.google.com',
    'docs.google.com',
    'drive.usercontent.google.com',
    'www.googleapis.com',
    'doc-00-00-docs.googleusercontent.com',
  ]),
};

export function isOAuthConfigured(): boolean {
  return Boolean(config.google.clientId && config.google.clientSecret);
}
