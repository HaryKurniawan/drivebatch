import { Router } from 'express';
import { config, isOAuthConfigured } from '../config.js';
import {
  generateAuthUrl,
  getAuthStatus,
  handleOAuthCallback,
  revokeSessionAuth,
  verifyAndConsumeOAuthState,
} from '../modules/googleOAuth.js';
import { downloadManager } from '../modules/downloadManager.js';
import { RequestWithSession } from '../modules/sessionStore.js';

export const authRouter = Router();

authRouter.get('/status', (req, res) => {
  const { sessionId } = req as RequestWithSession;
  res.json(getAuthStatus(sessionId));
});

authRouter.get('/google', (req, res) => {
  const { sessionId } = req as RequestWithSession;
  if (!isOAuthConfigured()) {
    res.status(503).json({
      error:
        'Google OAuth belum dikonfigurasi. Tambahkan GOOGLE_CLIENT_ID dan GOOGLE_CLIENT_SECRET di file .env.',
      configured: false,
    });
    return;
  }

  try {
    const authUrl = generateAuthUrl(sessionId);
    if (req.query.mode === 'json') {
      res.json({ authUrl });
      return;
    }
    res.redirect(authUrl);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Gagal membuat URL autentikasi Google.' });
  }
});

authRouter.get('/google/callback', async (req, res) => {
  const code = typeof req.query.code === 'string' ? req.query.code : '';
  const state = typeof req.query.state === 'string' ? req.query.state : '';
  const errorParam = typeof req.query.error === 'string' ? req.query.error : '';

  if (errorParam) {
    res.redirect(`${config.clientOrigin}/?auth=error&reason=${encodeURIComponent(errorParam)}`);
    return;
  }

  const stateSessionId = verifyAndConsumeOAuthState(state);
  if (!stateSessionId || !code) {
    res.redirect(`${config.clientOrigin}/?auth=error&reason=invalid_state`);
    return;
  }

  try {
    const user = await handleOAuthCallback(code, stateSessionId);
    downloadManager.recordActivity(
      'auth',
      'Akun Google terhubung',
      user?.email || 'OAuth 2.0 aktif'
    );
    res.redirect(`${config.clientOrigin}/?auth=success`);
  } catch (err: any) {
    res.redirect(
      `${config.clientOrigin}/?auth=error&reason=${encodeURIComponent(err?.message || 'token_exchange_failed')}`
    );
  }
});

authRouter.post('/logout', async (req, res) => {
  const { sessionId } = req as RequestWithSession;
  await revokeSessionAuth(sessionId);
  downloadManager.recordActivity('auth', 'Akun Google diputuskan', 'Token sesi dihapus');
  res.json({ ok: true });
});
