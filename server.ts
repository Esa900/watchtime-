import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { Request, Response } from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const SESSION_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const MAX_FAILED_ATTEMPTS = 10;

interface ScryptCredential {
  saltHex: string;
  hashHex: string;
}

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

// In-memory state (process.env.ADMIN_PASSCODE always overrides claimedPasscode)
let claimedPasscode: ScryptCredential | null = null;
const activeSessions = new Map<string, number>();
const failedAttempts = new Map<string, RateLimitEntry>();

function hashPasscode(passcode: string, saltHex: string): Buffer {
  return crypto.scryptSync(passcode, Buffer.from(saltHex, 'hex'), 64);
}

function createCredential(passcode: string): ScryptCredential {
  const saltHex = crypto.randomBytes(16).toString('hex');
  const hashHex = hashPasscode(passcode, saltHex).toString('hex');
  return { saltHex, hashHex };
}

function getEnvPasscode(): string {
  return (process.env.ADMIN_PASSCODE ?? '').trim();
}

function verifyAgainstEnv(input: string, envPasscode: string): boolean {
  const saltHex = crypto.randomBytes(16).toString('hex');
  const expected = hashPasscode(envPasscode, saltHex);
  const actual = hashPasscode(input, saltHex);
  return crypto.timingSafeEqual(expected, actual);
}

function verifyAgainstCredential(input: string, cred: ScryptCredential): boolean {
  const expected = Buffer.from(cred.hashHex, 'hex');
  const actual = hashPasscode(input, cred.saltHex);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token.length >= 16 && token.length <= 256 ? token : null;
}

function pruneExpiredSessions(): void {
  const now = Date.now();
  for (const [key, expiresAt] of activeSessions.entries()) {
    if (expiresAt <= now) {
      activeSessions.delete(key);
    }
  }
}

function isTokenValid(token: string | null): boolean {
  if (!token) return false;
  pruneExpiredSessions();
  const expiresAt = activeSessions.get(hashToken(token));
  return typeof expiresAt === 'number' && expiresAt > Date.now();
}

function issueSessionToken(): { token: string; expiresAt: number } {
  pruneExpiredSessions();
  const token = crypto.randomBytes(32).toString('base64url');
  const expiresAt = Date.now() + SESSION_TTL_MS;
  activeSessions.set(hashToken(token), expiresAt);
  return { token, expiresAt };
}

function getClientKey(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket.remoteAddress ?? 'unknown';
}

function checkRateLimit(clientKey: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const entry = failedAttempts.get(clientKey);
  if (!entry || entry.resetAt <= now) {
    return { allowed: true, retryAfterSec: 0 };
  }
  if (entry.count >= MAX_FAILED_ATTEMPTS) {
    return { allowed: false, retryAfterSec: Math.ceil((entry.resetAt - now) / 1000) };
  }
  return { allowed: true, retryAfterSec: 0 };
}

function recordFailedAttempt(clientKey: string): void {
  const now = Date.now();
  const entry = failedAttempts.get(clientKey);
  if (!entry || entry.resetAt <= now) {
    failedAttempts.set(clientKey, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

function clearFailedAttempts(clientKey: string): void {
  failedAttempts.delete(clientKey);
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));

  app.use('/api/admin', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.get('/api/admin/status', (req: Request, res: Response) => {
    const envPasscode = getEnvPasscode();
    const configured = envPasscode.length > 0 || claimedPasscode !== null;
    const token = extractBearerToken(req);
    const authenticated = configured && isTokenValid(token);

    res.json({
      configured,
      needsSetup: !configured,
      authenticated,
    });
  });

  app.post('/api/admin/claim', (req: Request, res: Response) => {
    const envPasscode = getEnvPasscode();
    if (envPasscode.length > 0 || claimedPasscode !== null) {
      res.status(409).json({
        error: 'Admin passcode is already configured.',
      });
      return;
    }

    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
    if (passcode.length < 6 || passcode.length > 128) {
      res.status(400).json({
        error: 'Passcode must be between 6 and 128 characters.',
      });
      return;
    }

    claimedPasscode = createCredential(passcode);
    const session = issueSessionToken();
    res.status(201).json(session);
  });

  app.post('/api/admin/verify', (req: Request, res: Response) => {
    const envPasscode = getEnvPasscode();
    if (envPasscode.length === 0 && claimedPasscode === null) {
      res.status(409).json({
        error: 'Admin passcode has not been configured yet.',
        needsSetup: true,
      });
      return;
    }

    const clientKey = getClientKey(req);
    const rate = checkRateLimit(clientKey);
    if (!rate.allowed) {
      res.status(429).json({
        error: `Too many failed attempts. Try again in ${Math.ceil(rate.retryAfterSec / 60)} minutes.`,
      });
      return;
    }

    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
    if (passcode.length === 0 || passcode.length > 128) {
      recordFailedAttempt(clientKey);
      res.status(400).json({ error: 'Please enter a valid passcode.' });
      return;
    }

    const valid =
      envPasscode.length > 0
        ? verifyAgainstEnv(passcode, envPasscode)
        : claimedPasscode !== null && verifyAgainstCredential(passcode, claimedPasscode);

    if (!valid) {
      recordFailedAttempt(clientKey);
      res.status(401).json({ error: 'Incorrect admin passcode.' });
      return;
    }

    clearFailedAttempts(clientKey);
    const session = issueSessionToken();
    res.json(session);
  });

  app.post('/api/admin/logout', (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (token) {
      activeSessions.delete(hashToken(token));
    }
    res.json({ ok: true });
  });

  // Return 404 for unknown API paths
  app.all('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Not found' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const indexHtml = path.join(distDir, 'index.html');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(indexHtml);
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`WatchGrid server listening on http://localhost:${PORT}`);
  });
}

void startServer();
