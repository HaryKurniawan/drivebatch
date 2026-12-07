import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { config } from './config.js';
import { sessionMiddleware } from './modules/sessionStore.js';
import { downloadManager } from './modules/downloadManager.js';
import { authRouter } from './routes/auth.js';
import { pdfRouter } from './routes/pdf.js';
import { linksRouter } from './routes/links.js';
import { downloadRouter } from './routes/download.js';
import { settingsRouter } from './routes/settings.js';

const app = express();

app.set('trust proxy', 1);

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: false,
  })
);

app.use(
  cors({
    origin: config.clientOrigin,
    credentials: true,
  })
);

app.use(cookieParser());
app.use(express.json({ limit: '4mb' }));
app.use(sessionMiddleware);

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 180,
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api', apiLimiter);

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'DriveBatch API', timestamp: new Date().toISOString() });
});

app.use('/api/auth', authRouter);
app.use('/api/pdf', pdfRouter);
app.use('/api/links', linksRouter);
app.use('/api/download', downloadRouter);
app.use('/api/settings', settingsRouter);
app.get('/api/stats', (_req, res) => {
  res.json({ stats: downloadManager.stats });
});

// Serve built frontend in production if present (works whether launched from root or server/)
const currentDir = path.dirname(fileURLToPath(import.meta.url));
const clientDist = path.resolve(currentDir, '..', '..', 'client', 'dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

// Global error handler (never leak stack traces in production)
app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const status = err?.status || (err?.code === 'LIMIT_FILE_SIZE' ? 413 : 500);
  const message =
    err?.code === 'LIMIT_FILE_SIZE'
      ? `Ukuran PDF melebihi batas maksimal (${Math.round(config.maxPdfSizeBytes / (1024 * 1024))} MB).`
      : err?.message || 'Terjadi kesalahan internal server.';
  res.status(status).json({ error: message });
});

// Periodic cleanup of expired temp uploads & job files every 15 minutes
const cleanupTimer = setInterval(() => {
  void downloadManager.cleanupExpiredTempFiles();
}, 15 * 60 * 1000);
cleanupTimer.unref();

app.listen(config.port, () => {
  console.log(`DriveBatch server running on http://localhost:${config.port}`);
});
