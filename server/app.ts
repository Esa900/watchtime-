import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { Express, NextFunction, Request, Response } from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const USER_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const ADMIN_SESSION_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const MAX_AUTH_ATTEMPTS = 12;

// On Vercel serverless, project directory is read-only; /tmp is writable per warm instance.
const DATA_DIR = process.env.VERCEL
  ? path.join('/tmp', 'watchgrid-data')
  : path.resolve(__dirname, '..', 'data');
const STORE_PATH = path.join(DATA_DIR, 'watchgrid-store.json');

type PlanId = '6_months' | '1_year' | 'lifetime';
type PaymentMethod = 'bkash' | 'nagad';
type PaymentStatus = 'pending' | 'approved' | 'rejected';
type MembershipStatus = 'active' | 'revoked';
type ScreenCount = 4 | 6 | 10 | 20;

const PLAN_PRICES: Record<PlanId, { priceBdt: number; durationDays: number | null }> = {
  '6_months': { priceBdt: 2250, durationDays: 180 },
  '1_year': { priceBdt: 3900, durationDays: 365 },
  lifetime: { priceBdt: 6500, durationDays: null },
};

const USERNAME_REGEX = /^[a-z0-9_.-]{3,30}$/;
const BD_PHONE_REGEX = /^01[3-9][0-9]{8}$/;
const TRX_ID_REGEX = /^[A-Za-z0-9]{6,20}$/;
const YOUTUBE_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

interface ScryptCredential {
  saltHex: string;
  hashHex: string;
}

interface StoredUser {
  id: string;
  fullName: string;
  username: string;
  phone: string;
  passwordSalt: string;
  passwordHash: string;
  createdAt: string;
}

interface StoredMembership {
  userId: string;
  username: string;
  fullName: string;
  planId: PlanId;
  status: MembershipStatus;
  approvedPaymentId: string;
  activatedAt: string;
  expiresAt: string | null;
  updatedAt: string;
}

interface StoredPayment {
  id: string;
  userId: string;
  username: string;
  fullName: string;
  planId: PlanId;
  amountBdt: number;
  method: PaymentMethod;
  senderNumber: string;
  trxId: string;
  status: PaymentStatus;
  adminNote?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt: string;
}

interface StoredVideoSession {
  id: string;
  userId: string;
  videoId: string;
  videoUrl: string;
  title: string;
  screenCount: ScreenCount;
  createdAt: string;
}

interface StoreData {
  users: StoredUser[];
  memberships: Record<string, StoredMembership>;
  payments: StoredPayment[];
  videoSessions: StoredVideoSession[];
  claimedAdminCredential: ScryptCredential | null;
}

interface SessionEntry {
  subjectId: string;
  expiresAt: number;
}

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

function emptyStore(): StoreData {
  return {
    users: [],
    memberships: {},
    payments: [],
    videoSessions: [],
    claimedAdminCredential: null,
  };
}

let lastStoreMtimeMs = 0;

function loadStore(): StoreData {
  try {
    if (!fs.existsSync(STORE_PATH)) return emptyStore();
    const stat = fs.statSync(STORE_PATH);
    lastStoreMtimeMs = stat.mtimeMs;
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoreData>;
    return {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      memberships:
        parsed.memberships && typeof parsed.memberships === 'object' ? parsed.memberships : {},
      payments: Array.isArray(parsed.payments) ? parsed.payments : [],
      videoSessions: Array.isArray(parsed.videoSessions) ? parsed.videoSessions : [],
      claimedAdminCredential: parsed.claimedAdminCredential ?? null,
    };
  } catch {
    return emptyStore();
  }
}

let store: StoreData = loadStore();

// Re-read store from disk if another process/worker updated it
function syncStoreFromDisk(): void {
  try {
    if (!fs.existsSync(STORE_PATH)) return;
    const stat = fs.statSync(STORE_PATH);
    if (stat.mtimeMs > lastStoreMtimeMs) {
      store = loadStore();
    }
  } catch {
    // keep current in-memory state
  }
}

function saveStore(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
    }
    const tmpPath = `${STORE_PATH}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmpPath, STORE_PATH);
    const stat = fs.statSync(STORE_PATH);
    lastStoreMtimeMs = stat.mtimeMs;
  } catch {
    // Keep serving from in-memory store if filesystem persistence is unavailable
  }
}

const userSessions = new Map<string, SessionEntry>();
const adminSessions = new Map<string, SessionEntry>();
const rateLimits = new Map<string, RateLimitEntry>();

function hashSecret(secret: string, saltHex: string): Buffer {
  return crypto.scryptSync(secret, Buffer.from(saltHex, 'hex'), 64);
}

function createCredential(secret: string): ScryptCredential {
  const saltHex = crypto.randomBytes(16).toString('hex');
  const hashHex = hashSecret(secret, saltHex).toString('hex');
  return { saltHex, hashHex };
}

function verifySecret(input: string, saltHex: string, hashHex: string): boolean {
  const expected = Buffer.from(hashHex, 'hex');
  const actual = hashSecret(input, saltHex);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

function verifyAgainstEnv(input: string, envValue: string): boolean {
  const saltHex = crypto.randomBytes(16).toString('hex');
  const expected = hashSecret(envValue, saltHex);
  const actual = hashSecret(input, saltHex);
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

function pruneMap(map: Map<string, SessionEntry>): void {
  const now = Date.now();
  for (const [key, entry] of map.entries()) {
    if (entry.expiresAt <= now) {
      map.delete(key);
    }
  }
}

function issueToken(
  map: Map<string, SessionEntry>,
  subjectId: string,
  ttlMs: number
): { token: string; expiresAt: number } {
  pruneMap(map);
  const token = crypto.randomBytes(32).toString('base64url');
  const expiresAt = Date.now() + ttlMs;
  map.set(hashToken(token), { subjectId, expiresAt });
  return { token, expiresAt };
}

function getValidSession(map: Map<string, SessionEntry>, token: string | null): SessionEntry | null {
  if (!token) return null;
  pruneMap(map);
  const entry = map.get(hashToken(token));
  if (!entry || entry.expiresAt <= Date.now()) return null;
  return entry;
}

function getClientKey(req: Request, scope: string): string {
  const forwarded = req.headers['x-forwarded-for'];
  const ip =
    typeof forwarded === 'string' && forwarded.length > 0
      ? forwarded.split(',')[0].trim()
      : req.socket.remoteAddress ?? 'unknown';
  return `${scope}:${ip}`;
}

function checkRateLimit(key: string): { allowed: boolean; retryMinutes: number } {
  const now = Date.now();
  const entry = rateLimits.get(key);
  if (!entry || entry.resetAt <= now) {
    return { allowed: true, retryMinutes: 0 };
  }
  if (entry.count >= MAX_AUTH_ATTEMPTS) {
    return { allowed: false, retryMinutes: Math.max(1, Math.ceil((entry.resetAt - now) / 60000)) };
  }
  return { allowed: true, retryMinutes: 0 };
}

function recordFailure(key: string): void {
  const now = Date.now();
  const entry = rateLimits.get(key);
  if (!entry || entry.resetAt <= now) {
    rateLimits.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

function clearFailures(key: string): void {
  rateLimits.delete(key);
}

function toSafeUser(user: StoredUser) {
  return {
    id: user.id,
    fullName: user.fullName,
    username: user.username,
    phone: user.phone,
    createdAt: user.createdAt,
  };
}

function isMembershipActive(membership: StoredMembership | null | undefined): boolean {
  if (!membership || membership.status !== 'active') return false;
  if (!membership.expiresAt) return true;
  return new Date(membership.expiresAt).getTime() > Date.now();
}

function getEnvAdminPasscode(): string {
  return (process.env.ADMIN_PASSCODE ?? '').trim();
}

function requireUser(req: Request, res: Response): StoredUser | null {
  const session = getValidSession(userSessions, extractBearerToken(req));
  if (!session) {
    res.status(401).json({ error: 'অনুগ্রহ করে প্রথমে লগইন করুন।' });
    return null;
  }
  const user = store.users.find((u) => u.id === session.subjectId);
  if (!user) {
    res.status(401).json({ error: 'অ্যাকাউন্ট পাওয়া যায়নি। আবার লগইন করুন।' });
    return null;
  }
  return user;
}

function requireAdmin(req: Request, res: Response): boolean {
  const session = getValidSession(adminSessions, extractBearerToken(req));
  if (!session || session.subjectId !== 'admin') {
    res.status(401).json({ error: 'Admin authentication required.' });
    return false;
  }
  return true;
}

function isPlanId(value: unknown): value is PlanId {
  return value === '6_months' || value === '1_year' || value === 'lifetime';
}

function buildUserBundle(user: StoredUser) {
  const membership = store.memberships[user.id] ?? null;
  const payments = store.payments
    .filter((p) => p.userId === user.id)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const savedSessions = store.videoSessions
    .filter((s) => s.userId === user.id)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  return {
    user: toSafeUser(user),
    membership,
    payments,
    savedSessions,
  };
}

function buildAdminOverview() {
  const payments = [...store.payments].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
  const memberships = Object.values(store.memberships).sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );
  const users = [...store.users]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .map((u) => ({
      ...toSafeUser(u),
      membership: store.memberships[u.id] ?? null,
      paymentCount: store.payments.filter((p) => p.userId === u.id).length,
    }));

  const approvedRevenue = payments
    .filter((p) => p.status === 'approved')
    .reduce((sum, p) => sum + p.amountBdt, 0);
  const pendingCount = payments.filter((p) => p.status === 'pending').length;
  const activeMembers = memberships.filter((m) => isMembershipActive(m)).length;

  return {
    users,
    payments,
    memberships,
    metrics: {
      approvedRevenue,
      pendingCount,
      activeMembers,
      totalUsers: users.length,
    },
  };
}

function activateMembershipForUser(
  user: StoredUser,
  planId: PlanId,
  approvedPaymentId: string
): StoredMembership {
  const now = new Date();
  const planMeta = PLAN_PRICES[planId];
  const expiresAt =
    planMeta.durationDays === null
      ? null
      : new Date(now.getTime() + planMeta.durationDays * 24 * 60 * 60 * 1000).toISOString();

  const record: StoredMembership = {
    userId: user.id,
    username: user.username,
    fullName: user.fullName,
    planId,
    status: 'active',
    approvedPaymentId,
    activatedAt: now.toISOString(),
    expiresAt,
    updatedAt: now.toISOString(),
  };

  store.memberships[user.id] = record;
  return record;
}

function lockMembershipForUser(user: StoredUser): StoredMembership {
  const now = new Date().toISOString();
  const existing = store.memberships[user.id];
  const record: StoredMembership = {
    userId: user.id,
    username: user.username,
    fullName: user.fullName,
    planId: existing?.planId ?? '6_months',
    status: 'revoked',
    approvedPaymentId: existing?.approvedPaymentId ?? `admin_lock_${Date.now()}`,
    activatedAt: existing?.activatedAt ?? now,
    expiresAt: existing?.expiresAt ?? null,
    updatedAt: now,
  };

  store.memberships[user.id] = record;
  return record;
}

export function createApiApp(): Express {
  const app = express();
  app.disable('x-powered-by');

  const jsonParser = express.json({ limit: '32kb' });
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.body && typeof req.body === 'object') {
      next();
      return;
    }
    jsonParser(req, res, next);
  });

  app.use('/api', (_req, res, next) => {
    syncStoreFromDisk();
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    next();
  });

  // --- USER AUTH ROUTES ---

  app.post('/api/auth/register', (req: Request, res: Response) => {
    const rateKey = getClientKey(req, 'register');
    const rate = checkRateLimit(rateKey);
    if (!rate.allowed) {
      res.status(429).json({
        error: `অনেকবার চেষ্টা করা হয়েছে। ${rate.retryMinutes} মিনিট পর আবার চেষ্টা করুন।`,
      });
      return;
    }

    const rawFullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
    const rawUsername =
      typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
    const rawPhone =
      typeof req.body?.phone === 'string' ? req.body.phone.replace(/[\s-]/g, '') : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (rawFullName.length < 2 || rawFullName.length > 80) {
      recordFailure(rateKey);
      res.status(400).json({ error: 'আপনার সঠিক নাম লিখুন (২ থেকে ৮০ অক্ষর)।' });
      return;
    }

    if (!USERNAME_REGEX.test(rawUsername)) {
      recordFailure(rateKey);
      res.status(400).json({
        error: 'ইউজারনেম ৩–৩০ অক্ষরের হতে হবে (শুধু ইংরেজি ছোট হাতের অক্ষর, সংখ্যা, _ . -)।',
      });
      return;
    }

    if (rawPhone.length > 0 && !BD_PHONE_REGEX.test(rawPhone)) {
      recordFailure(rateKey);
      res.status(400).json({
        error: 'সঠিক ১১ সংখ্যার মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX), অথবা খালি রাখুন।',
      });
      return;
    }

    if (password.length < 6 || password.length > 128) {
      recordFailure(rateKey);
      res.status(400).json({ error: 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।' });
      return;
    }

    if (store.users.some((u) => u.username === rawUsername)) {
      recordFailure(rateKey);
      res.status(409).json({
        error: 'এই ইউজারনেমটি ইতিমধ্যেই নেওয়া হয়েছে। অন্য ইউজারনেম চেষ্টা করুন বা লগইন করুন।',
      });
      return;
    }

    clearFailures(rateKey);
    const cred = createCredential(password);
    const newUser: StoredUser = {
      id: `usr_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      fullName: rawFullName,
      username: rawUsername,
      phone: rawPhone,
      passwordSalt: cred.saltHex,
      passwordHash: cred.hashHex,
      createdAt: new Date().toISOString(),
    };

    store.users.push(newUser);
    saveStore();

    const session = issueToken(userSessions, newUser.id, USER_SESSION_TTL_MS);
    res.status(201).json({
      token: session.token,
      expiresAt: session.expiresAt,
      ...buildUserBundle(newUser),
    });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const rateKey = getClientKey(req, 'login');
    const rate = checkRateLimit(rateKey);
    if (!rate.allowed) {
      res.status(429).json({
        error: `অনেকবার ভুল চেষ্টা হয়েছে। ${rate.retryMinutes} মিনিট পর আবার চেষ্টা করুন।`,
      });
      return;
    }

    const rawUsername =
      typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!rawUsername || !password || password.length > 128) {
      recordFailure(rateKey);
      res.status(400).json({ error: 'ইউজারনেম এবং পাসওয়ার্ড দিন।' });
      return;
    }

    const user = store.users.find((u) => u.username === rawUsername);
    if (!user || !verifySecret(password, user.passwordSalt, user.passwordHash)) {
      recordFailure(rateKey);
      res.status(401).json({ error: 'ইউজারনেম বা পাসওয়ার্ড ভুল হয়েছে।' });
      return;
    }

    clearFailures(rateKey);
    const session = issueToken(userSessions, user.id, USER_SESSION_TTL_MS);
    res.json({
      token: session.token,
      expiresAt: session.expiresAt,
      ...buildUserBundle(user),
    });
  });

  app.get('/api/auth/me', (req: Request, res: Response) => {
    const user = requireUser(req, res);
    if (!user) return;
    res.json(buildUserBundle(user));
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (token) {
      userSessions.delete(hashToken(token));
    }
    res.json({ ok: true });
  });

  // --- USER PAYMENT & VIDEO SESSION ROUTES ---

  app.post('/api/payments', (req: Request, res: Response) => {
    const user = requireUser(req, res);
    if (!user) return;

    const planId = req.body?.planId;
    const method = req.body?.method;
    const rawSender =
      typeof req.body?.senderNumber === 'string' ? req.body.senderNumber.replace(/[\s-]/g, '') : '';
    const rawTrxId =
      typeof req.body?.trxId === 'string' ? req.body.trxId.trim().toUpperCase() : '';

    if (!isPlanId(planId)) {
      res.status(400).json({ error: 'সঠিক মেম্বারশিপ প্ল্যান নির্বাচন করুন।' });
      return;
    }

    if (method !== 'bkash' && method !== 'nagad') {
      res.status(400).json({ error: 'পেমেন্ট মাধ্যম bKash বা Nagad হতে হবে।' });
      return;
    }

    if (!BD_PHONE_REGEX.test(rawSender)) {
      res.status(400).json({ error: 'সঠিক ১১ সংখ্যার bKash বা Nagad নম্বর দিন (01XXXXXXXXX)।' });
      return;
    }

    if (!TRX_ID_REGEX.test(rawTrxId)) {
      res.status(400).json({ error: 'সঠিক Transaction ID দিন (৬–২০ অক্ষর/সংখ্যা)।' });
      return;
    }

    if (store.payments.some((p) => p.trxId === rawTrxId && p.status !== 'rejected')) {
      res.status(409).json({ error: 'এই Transaction ID ইতিমধ্যেই জমা দেওয়া হয়েছে।' });
      return;
    }

    const now = new Date().toISOString();
    const payment: StoredPayment = {
      id: `pay_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      userId: user.id,
      username: user.username,
      fullName: user.fullName,
      planId,
      amountBdt: PLAN_PRICES[planId].priceBdt,
      method,
      senderNumber: rawSender,
      trxId: rawTrxId,
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    };

    store.payments.push(payment);
    saveStore();
    res.status(201).json({ payment });
  });

  app.post('/api/sessions', (req: Request, res: Response) => {
    const user = requireUser(req, res);
    if (!user) return;

    if (!isMembershipActive(store.memberships[user.id])) {
      res.status(403).json({ error: 'ভিডিও সেভ করতে সক্রিয় মেম্বারশিপ প্রয়োজন।' });
      return;
    }

    const videoId = typeof req.body?.videoId === 'string' ? req.body.videoId.trim() : '';
    const videoUrl = typeof req.body?.videoUrl === 'string' ? req.body.videoUrl.trim() : '';
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const screenCount = Number(req.body?.screenCount);

    if (!YOUTUBE_ID_REGEX.test(videoId)) {
      res.status(400).json({ error: 'সঠিক YouTube ভিডিও আইডি নয়।' });
      return;
    }

    if (videoUrl.length < 10 || videoUrl.length > 300) {
      res.status(400).json({ error: 'সঠিক YouTube ভিডিও লিংক দিন।' });
      return;
    }

    if (title.length < 1 || title.length > 120) {
      res.status(400).json({ error: 'ভিডিওর নাম ১–১২০ অক্ষরের হতে হবে।' });
      return;
    }

    if (![4, 6, 10, 20].includes(screenCount)) {
      res.status(400).json({ error: 'সঠিক স্ক্রিন সংখ্যা নির্বাচন করুন।' });
      return;
    }

    const sessionRecord: StoredVideoSession = {
      id: `vid_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      userId: user.id,
      videoId,
      videoUrl,
      title,
      screenCount: screenCount as ScreenCount,
      createdAt: new Date().toISOString(),
    };

    store.videoSessions.push(sessionRecord);
    saveStore();
    res.status(201).json({ session: sessionRecord });
  });

  app.delete('/api/sessions/:id', (req: Request, res: Response) => {
    const user = requireUser(req, res);
    if (!user) return;

    const id = req.params.id;
    const idx = store.videoSessions.findIndex((s) => s.id === id && s.userId === user.id);
    if (idx === -1) {
      res.status(404).json({ error: 'সেভড ভিডিও পাওয়া যায়নি।' });
      return;
    }

    store.videoSessions.splice(idx, 1);
    saveStore();
    res.json({ ok: true });
  });

  // --- ADMIN PASSCODE LOCK & MANAGEMENT ROUTES ---

  app.get('/api/admin/status', (req: Request, res: Response) => {
    const envPasscode = getEnvAdminPasscode();
    const configured = envPasscode.length > 0 || store.claimedAdminCredential !== null;
    const session = getValidSession(adminSessions, extractBearerToken(req));
    res.json({
      configured,
      needsSetup: !configured,
      authenticated: configured && session?.subjectId === 'admin',
    });
  });

  app.post('/api/admin/claim', (req: Request, res: Response) => {
    const envPasscode = getEnvAdminPasscode();
    if (envPasscode.length > 0 || store.claimedAdminCredential !== null) {
      res.status(409).json({ error: 'Admin passcode is already configured.' });
      return;
    }

    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
    if (passcode.length < 6 || passcode.length > 128) {
      res.status(400).json({ error: 'Passcode must be between 6 and 128 characters.' });
      return;
    }

    store.claimedAdminCredential = createCredential(passcode);
    saveStore();
    const session = issueToken(adminSessions, 'admin', ADMIN_SESSION_TTL_MS);
    res.status(201).json(session);
  });

  app.post('/api/admin/verify', (req: Request, res: Response) => {
    const envPasscode = getEnvAdminPasscode();
    if (envPasscode.length === 0 && store.claimedAdminCredential === null) {
      res.status(409).json({
        error: 'Admin passcode has not been configured yet.',
        needsSetup: true,
      });
      return;
    }

    const rateKey = getClientKey(req, 'admin');
    const rate = checkRateLimit(rateKey);
    if (!rate.allowed) {
      res.status(429).json({
        error: `অনেকবার ভুল চেষ্টা হয়েছে। ${rate.retryMinutes} মিনিট পর আবার চেষ্টা করুন।`,
      });
      return;
    }

    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
    if (!passcode || passcode.length > 128) {
      recordFailure(rateKey);
      res.status(400).json({ error: 'সঠিক পাসওয়ার্ড দিন।' });
      return;
    }

    const valid =
      envPasscode.length > 0
        ? verifyAgainstEnv(passcode, envPasscode)
        : store.claimedAdminCredential !== null &&
          verifySecret(
            passcode,
            store.claimedAdminCredential.saltHex,
            store.claimedAdminCredential.hashHex
          );

    if (!valid) {
      recordFailure(rateKey);
      res.status(401).json({ error: 'ভুল অ্যাডমিন পাসওয়ার্ড!' });
      return;
    }

    clearFailures(rateKey);
    const session = issueToken(adminSessions, 'admin', ADMIN_SESSION_TTL_MS);
    res.json(session);
  });

  app.post('/api/admin/logout', (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (token) {
      adminSessions.delete(hashToken(token));
    }
    res.json({ ok: true });
  });

  app.get('/api/admin/overview', (req: Request, res: Response) => {
    if (!requireAdmin(req, res)) return;
    res.json(buildAdminOverview());
  });

  app.post('/api/admin/payments/:id/approve', (req: Request, res: Response) => {
    if (!requireAdmin(req, res)) return;

    const payment = store.payments.find((p) => p.id === req.params.id);
    if (!payment) {
      res.status(404).json({ error: 'Payment not found.' });
      return;
    }

    const user = store.users.find((u) => u.id === payment.userId);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const now = new Date().toISOString();
    payment.status = 'approved';
    payment.adminNote = 'Payment verified and membership unlocked.';
    payment.reviewedAt = now;
    payment.updatedAt = now;

    activateMembershipForUser(user, payment.planId, payment.id);
    saveStore();
    res.json(buildAdminOverview());
  });

  app.post('/api/admin/payments/:id/reject', (req: Request, res: Response) => {
    if (!requireAdmin(req, res)) return;

    const payment = store.payments.find((p) => p.id === req.params.id);
    if (!payment) {
      res.status(404).json({ error: 'Payment not found.' });
      return;
    }

    const rawNote = typeof req.body?.note === 'string' ? req.body.note.trim() : '';
    const now = new Date().toISOString();
    payment.status = 'rejected';
    payment.adminNote = (rawNote || 'Transaction ID could not be verified.').slice(0, 300);
    payment.reviewedAt = now;
    payment.updatedAt = now;

    saveStore();
    res.json(buildAdminOverview());
  });

  app.delete('/api/admin/payments/:id', (req: Request, res: Response) => {
    if (!requireAdmin(req, res)) return;

    const idx = store.payments.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Payment not found.' });
      return;
    }

    store.payments.splice(idx, 1);
    saveStore();
    res.json(buildAdminOverview());
  });

  app.post('/api/admin/memberships/:userId/toggle', (req: Request, res: Response) => {
    if (!requireAdmin(req, res)) return;

    const membership = store.memberships[req.params.userId];
    if (!membership) {
      res.status(404).json({ error: 'Membership not found.' });
      return;
    }

    membership.status = membership.status === 'active' ? 'revoked' : 'active';
    membership.updatedAt = new Date().toISOString();
    saveStore();
    res.json(buildAdminOverview());
  });

  app.post('/api/admin/memberships/:userId/grant', (req: Request, res: Response) => {
    if (!requireAdmin(req, res)) return;

    const user = store.users.find((u) => u.id === req.params.userId);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const planId = req.body?.planId;
    if (!isPlanId(planId)) {
      res.status(400).json({ error: 'Invalid planId.' });
      return;
    }

    activateMembershipForUser(user, planId, `admin_grant_${Date.now()}`);
    saveStore();
    res.json(buildAdminOverview());
  });

  app.post('/api/admin/memberships/:userId/lock', (req: Request, res: Response) => {
    if (!requireAdmin(req, res)) return;

    const user = store.users.find((u) => u.id === req.params.userId);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    lockMembershipForUser(user);
    saveStore();
    res.json(buildAdminOverview());
  });

  app.delete('/api/admin/users/:userId', (req: Request, res: Response) => {
    if (!requireAdmin(req, res)) return;

    const userId = req.params.userId;
    const idx = store.users.findIndex((u) => u.id === userId);
    if (idx === -1) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    store.users.splice(idx, 1);
    delete store.memberships[userId];
    store.payments = store.payments.filter((p) => p.userId !== userId);
    store.videoSessions = store.videoSessions.filter((s) => s.userId !== userId);
    for (const [tokenHash, entry] of userSessions.entries()) {
      if (entry.subjectId === userId) {
        userSessions.delete(tokenHash);
      }
    }
    saveStore();
    res.json(buildAdminOverview());
  });

  app.all('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Not found' });
  });

  return app;
}
