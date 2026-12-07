import { Router } from 'express';
import { downloadManager } from '../modules/downloadManager.js';
import {
  getSessionSettings,
  RequestWithSession,
  updateSessionSettings,
} from '../modules/sessionStore.js';
import { AppSettings } from '../types.js';

export const settingsRouter = Router();

settingsRouter.get('/', (req, res) => {
  const { sessionId } = req as RequestWithSession;
  res.json({ settings: getSessionSettings(sessionId) });
});

settingsRouter.put('/', (req, res) => {
  const { sessionId } = req as RequestWithSession;
  const updated = updateSessionSettings(sessionId, req.body as Partial<AppSettings>);
  res.json({ settings: updated });
});

settingsRouter.get('/stats', (_req, res) => {
  res.json({ stats: downloadManager.stats });
});
