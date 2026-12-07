import crypto from 'node:crypto';
import { google } from 'googleapis';
import type { OAuth2Client, Credentials } from 'google-auth-library';
import { config, isOAuthConfigured } from '../config.js';

export interface UserProfileInfo {
  email: string;
  name?: string;
  picture?: string;
}

interface EncryptedTokenRecord {
  iv: string;
  tag: string;
  ciphertext: string;
  user?: UserProfileInfo;
  updatedAt: number;
}

const DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
];

// Derive 32-byte AES-256-GCM encryption key from sessionSecret
const ENCRYPTION_KEY = crypto.scryptSync(config.sessionSecret, 'drivebatch-oauth-salt', 32);

// In-memory encrypted token store keyed by sessionId (never stores plaintext tokens)
const encryptedSessionTokens = new Map<string, EncryptedTokenRecord>();
// Short-lived CSRF OAuth state store: state -> { sessionId, createdAt }
const pendingOAuthStates = new Map<string, { sessionId: string; createdAt: number }>();

function encryptTokens(tokens: Credentials): { iv: string; tag: string; ciphertext: string } {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', ENCRYPTION_KEY, iv);
  const json = JSON.stringify(tokens);
  const encrypted = Buffer.concat([cipher.update(json, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ciphertext: encrypted.toString('base64'),
  };
}

function decryptTokens(record: EncryptedTokenRecord): Credentials {
  const iv = Buffer.from(record.iv, 'base64');
  const tag = Buffer.from(record.tag, 'base64');
  const ciphertext = Buffer.from(record.ciphertext, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', ENCRYPTION_KEY, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  return JSON.parse(decrypted) as Credentials;
}

export function createOAuthClient(): OAuth2Client {
  if (!isOAuthConfigured()) {
    throw new Error(
      'Google OAuth is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env.'
    );
  }
  return new google.auth.OAuth2(
    config.google.clientId,
    config.google.clientSecret,
    config.google.redirectUri
  );
}

export function generateAuthUrl(sessionId: string): string {
  const oauth2Client = createOAuthClient();
  const state = crypto.randomBytes(24).toString('hex');

  // Cleanup expired states (> 10 minutes)
  const now = Date.now();
  for (const [key, val] of pendingOAuthStates.entries()) {
    if (now - val.createdAt > 10 * 60 * 1000) {
      pendingOAuthStates.delete(key);
    }
  }

  pendingOAuthStates.set(state, { sessionId, createdAt: now });

  return oauth2Client.generateAuthUrl({
    access_type: 'offline',
    scope: DRIVE_SCOPES,
    prompt: 'consent',
    include_granted_scopes: true,
    state,
  });
}

export function verifyAndConsumeOAuthState(state: string): string | null {
  const entry = pendingOAuthStates.get(state);
  if (!entry) return null;
  pendingOAuthStates.delete(state);
  if (Date.now() - entry.createdAt > 10 * 60 * 1000) {
    return null;
  }
  return entry.sessionId;
}

export async function handleOAuthCallback(code: string, sessionId: string): Promise<UserProfileInfo | undefined> {
  const oauth2Client = createOAuthClient();
  const { tokens } = await oauth2Client.getToken(code);
  oauth2Client.setCredentials(tokens);

  let user: UserProfileInfo | undefined;
  try {
    const oauth2 = google.oauth2({ version: 'v2', auth: oauth2Client });
    const res = await oauth2.userinfo.get();
    if (res.data.email) {
      user = {
        email: res.data.email,
        name: res.data.name || undefined,
        picture: res.data.picture || undefined,
      };
    }
  } catch {
    // Non-fatal if profile lookup fails
  }

  const encrypted = encryptTokens(tokens);
  encryptedSessionTokens.set(sessionId, {
    ...encrypted,
    user,
    updatedAt: Date.now(),
  });

  return user;
}

export function getAuthorizedClient(sessionId?: string): OAuth2Client | null {
  if (!sessionId || !isOAuthConfigured()) return null;
  const record = encryptedSessionTokens.get(sessionId);
  if (!record) return null;

  try {
    const tokens = decryptTokens(record);
    const client = createOAuthClient();
    client.setCredentials(tokens);

    // Persist refreshed tokens securely whenever google-auth-library refreshes them
    client.on('tokens', (newTokens) => {
      const merged = { ...tokens, ...newTokens };
      const reEncrypted = encryptTokens(merged);
      encryptedSessionTokens.set(sessionId, {
        ...reEncrypted,
        user: record.user,
        updatedAt: Date.now(),
      });
    });

    return client;
  } catch {
    encryptedSessionTokens.delete(sessionId);
    return null;
  }
}

export function getAuthStatus(sessionId?: string): {
  configured: boolean;
  connected: boolean;
  user?: UserProfileInfo;
} {
  const configured = isOAuthConfigured();
  if (!sessionId || !configured) {
    return { configured, connected: false };
  }
  const record = encryptedSessionTokens.get(sessionId);
  if (!record) {
    return { configured, connected: false };
  }
  return {
    configured,
    connected: true,
    user: record.user,
  };
}

export async function revokeSessionAuth(sessionId: string): Promise<void> {
  const record = encryptedSessionTokens.get(sessionId);
  if (!record) return;

  try {
    const tokens = decryptTokens(record);
    if (tokens.access_token && isOAuthConfigured()) {
      const client = createOAuthClient();
      await client.revokeToken(tokens.access_token).catch(() => {});
    }
  } finally {
    encryptedSessionTokens.delete(sessionId);
  }
}
