import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  getDb,
  withTransaction,
  getAdminPermissions,
  writeAuditLog,
  createNotification,
  newAccountNumber,
  SUPER_ADMIN_PHONE,
} from './server/db.ts';
import {
  hashPassword,
  verifyPassword,
  generateSessionToken,
  hashSessionToken,
  setSessionCookie,
  clearSessionCookie,
  extractSessionToken,
  verifyCsrfHeader,
  saveSafeImageDataUrl,
  resolveSafeUploadPath,
  isSafeImageUrl,
} from './server/security.ts';
import {
  consumeAndAdvanceOutcome,
  generateAppleOutcome,
  generateCrashOutcome,
  generateDiceOutcome,
  generateGemsOutcome,
  generateOutcomeForGame,
  getScriptSetting,
  setScriptSetting,
} from './server/gameEngine.ts';
import {
  APPLE_BAD_COUNT_BY_ROW,
  APPLE_COLS,
  APPLE_ROWS,
  GEMS_GRID_SIZE,
  MIN_BET_EGP,
  MIN_DEPOSIT_EGP,
  MIN_WITHDRAW_EGP,
  calculateCrashMultiplierAtTime,
  calculateGemsMultiplier,
  estimateCrashDurationSec,
  evaluateDiceBet,
  getAppleMultiplier,
  isValidPhone,
  normalizePhone,
  roundMoney,
  validateBetAmount,
  validateDepositAmount,
  type DiceBetChoice,
} from './src/game/rules.ts';
import type {
  GameSlug,
  PublicUser,
  ScriptOutcomeApple,
  ScriptOutcomeCrash,
  ScriptOutcomeDice,
  ScriptOutcomeGems,
} from './src/types.ts';

// Boot DB early
getDb();

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '8mb' }));

// Global CSRF guard for cookie-authenticated mutations
app.use((req: Request, res: Response, next: NextFunction) => {
  if (!verifyCsrfHeader(req)) {
    res.status(403).json({ error: 'طلب غير مصرح به.' });
    return;
  }
  next();
});

// Express request augmentation
interface AuthedRequest extends Request {
  user?: PublicUser;
  sessionTokenHash?: string;
}

function loadPublicUser(userId: number): PublicUser | null {
  const db = getDb();
  const row = db
    .prepare(`
      SELECT u.id, u.account_number, u.phone, u.full_name, u.avatar_url, u.status, u.created_at,
             COALESCE(w.balance, 0) as balance
      FROM Users u
      LEFT JOIN VirtualWallets w ON w.user_id = u.id
      WHERE u.id = ?
    `)
    .get(userId) as
    | {
        id: number;
        account_number: string;
        phone: string;
        full_name: string;
        avatar_url: string | null;
        status: 'active' | 'disabled';
        created_at: string;
        balance: number;
      }
    | undefined;
  if (!row) return null;
  const admin = getAdminPermissions(row.id);
  return {
    id: row.id,
    accountNumber: row.account_number,
    phone: row.phone,
    fullName: row.full_name,
    avatarUrl: row.avatar_url,
    balance: roundMoney(row.balance),
    status: row.status,
    createdAt: row.created_at,
    isAdmin: Boolean(admin),
    adminRole: (admin?.roleSlug as PublicUser['adminRole']) || null,
    adminPermissions: admin?.permissions || [],
  };
}

function attachUser(req: AuthedRequest, _res: Response, next: NextFunction): void {
  const rawToken = extractSessionToken(req);
  if (!rawToken) {
    next();
    return;
  }
  const tokenHash = hashSessionToken(rawToken);
  const db = getDb();
  const sess = db
    .prepare(`SELECT user_id, expires_at FROM Sessions WHERE token_hash = ?`)
    .get(tokenHash) as { user_id: number; expires_at: string } | undefined;
  if (!sess) {
    next();
    return;
  }
  if (new Date(sess.expires_at).getTime() < Date.now()) {
    db.prepare('DELETE FROM Sessions WHERE token_hash = ?').run(tokenHash);
    next();
    return;
  }
  const user = loadPublicUser(sess.user_id);
  if (user && user.status === 'active') {
    req.user = user;
    req.sessionTokenHash = tokenHash;
  }
  next();
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'يرجى تسجيل الدخول أولاً.' });
    return;
  }
  next();
}

function requireAdmin(perm?: string) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.user || !req.user.isAdmin) {
      res.status(403).json({ error: 'غير مصرح لك بالوصول إلى هذا القسم.' });
      return;
    }
    if (
      perm &&
      req.user.adminRole !== 'super_admin' &&
      !(req.user.adminPermissions || []).includes(perm)
    ) {
      res.status(403).json({ error: 'لا تملك صلاحية تنفيذ هذا الإجراء.' });
      return;
    }
    next();
  };
}

app.use(attachUser);

// Helpers
function getSetting(key: string, fallback = ''): string {
  const row = getDb().prepare('SELECT value FROM PlatformSettings WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  return row ? row.value : fallback;
}

function setSetting(key: string, value: string): void {
  getDb()
    .prepare(
      `INSERT INTO PlatformSettings (key, value, updated_at) VALUES (?, ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
    )
    .run(key, value);
}

function applyBalanceDelta(
  userId: number,
  delta: number,
  type: 'deposit' | 'withdrawal' | 'bet' | 'win' | 'refund' | 'adjustment',
  description: string,
  refType: string | null = null,
  refId: number | null = null
): number {
  const db = getDb();
  db.prepare('INSERT OR IGNORE INTO VirtualWallets (user_id, balance) VALUES (?, 0)').run(userId);
  const current = db.prepare('SELECT balance FROM VirtualWallets WHERE user_id = ?').get(userId) as {
    balance: number;
  };
  const next = roundMoney(current.balance + delta);
  if (next < 0) {
    throw new Error('INSUFFICIENT_BALANCE');
  }
  db.prepare("UPDATE VirtualWallets SET balance = ?, updated_at = datetime('now') WHERE user_id = ?").run(
    next,
    userId
  );
  db.prepare(`
    INSERT INTO VirtualTransactions (user_id, type, amount, balance_after, description, reference_type, reference_id)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(userId, type, roundMoney(delta), next, description, refType, refId);
  return next;
}

// ============================================================
// LIVE AUTHORITATIVE CRASH ENGINE (In-Memory Synced with SCRIPT)
// ============================================================
interface CrashActiveBet {
  userId: number;
  slot: 0 | 1;
  usernameMasked: string;
  amount: number;
  autoCashout: number | null;
  cashedOut: boolean;
  cashoutMultiplier: number;
  payout: number;
}

interface CrashBettorDisplay {
  username: string;
  odds: number;
  bet: number;
  win: number;
  isUser?: boolean;
}

const CRASH_BETTING_MS = 6500;
const CRASH_EXPLODED_MS = 3200;

interface CrashState {
  roundNumber: number;
  roundCode: string;
  phase: 'betting' | 'flying' | 'crashed';
  phaseStartedAt: number;
  crashPoint: number;
  currentMultiplier: number;
  history: Array<{ roundCode: string; crashPoint: number; timestamp: number }>;
  bets: CrashActiveBet[];
  ambientBettors: CrashBettorDisplay[];
}

function generateAmbientBettors(): CrashBettorDisplay[] {
  const count = 12;
  const list: CrashBettorDisplay[] = [];
  for (let i = 0; i < count; i++) {
    const prefix = crypto.randomInt(10, 99);
    const bet = [10, 20, 50, 100, 200, 250, 400, 500, 750, 1000][crypto.randomInt(0, 10)];
    list.push({
      username: `${prefix}*******`,
      odds: 0,
      bet,
      win: 0,
    });
  }
  return list.sort((a, b) => b.bet - a.bet);
}

const crashEngine: CrashState = {
  roundNumber: 1,
  roundCode: 'CR-10001',
  phase: 'betting',
  phaseStartedAt: Date.now(),
  crashPoint: 2.84,
  currentMultiplier: 1.0,
  history: [
    { roundCode: 'CR-9994', crashPoint: 1.42, timestamp: Date.now() - 120000 },
    { roundCode: 'CR-9995', crashPoint: 3.18, timestamp: Date.now() - 100000 },
    { roundCode: 'CR-9996', crashPoint: 1.15, timestamp: Date.now() - 80000 },
    { roundCode: 'CR-9997', crashPoint: 6.45, timestamp: Date.now() - 60000 },
    { roundCode: 'CR-9998', crashPoint: 2.09, timestamp: Date.now() - 40000 },
    { roundCode: 'CR-9999', crashPoint: 1.87, timestamp: Date.now() - 25000 },
    { roundCode: 'CR-10000', crashPoint: 4.12, timestamp: Date.now() - 10000 },
  ],
  bets: [],
  ambientBettors: generateAmbientBettors(),
};

function startNextCrashRound(): void {
  const locked = getScriptSetting('crash').nextOutcome as ScriptOutcomeCrash;
  crashEngine.roundNumber += 1;
  crashEngine.roundCode = locked.roundCode || `CR-${crypto.randomInt(10000, 99999)}`;
  crashEngine.crashPoint = Math.max(1.01, roundMoney(Number(locked.crashPoint) || 2.0));
  crashEngine.phase = 'betting';
  crashEngine.phaseStartedAt = Date.now();
  crashEngine.currentMultiplier = 1.0;
  crashEngine.bets = [];
  crashEngine.ambientBettors = generateAmbientBettors();
}

function settleCrashCashout(bet: CrashActiveBet, multiplier: number): void {
  if (bet.cashedOut) return;
  const mult = roundMoney(multiplier);
  const payout = roundMoney(bet.amount * mult);
  bet.cashedOut = true;
  bet.cashoutMultiplier = mult;
  bet.payout = payout;
  try {
    withTransaction(() => {
      const db = getDb();
      applyBalanceDelta(
        bet.userId,
        payout,
        'win',
        `ربح جولة الطيارة ${crashEngine.roundCode} بمعامل x${mult.toFixed(2)}`,
        'game_crash',
        null
      );
      const rc = `${crashEngine.roundCode}-U${bet.userId}-S${bet.slot}-${crypto.randomInt(100, 999)}`;
      db.prepare(`
        INSERT INTO GameRounds (round_code, game_slug, user_id, bet_amount, multiplier, payout_amount, outcome, summary, details_json)
        VALUES (?, 'crash', ?, ?, ?, ?, 'cashout', ?, ?)
      `).run(
        rc,
        bet.userId,
        bet.amount,
        mult,
        payout,
        `سحب عند x${mult.toFixed(2)} (انفجار x${crashEngine.crashPoint.toFixed(2)})`,
        JSON.stringify({ crashPoint: crashEngine.crashPoint, slot: bet.slot })
      );
    });
  } catch (err) {
    console.error('Failed to settle crash cashout', err);
  }
}

function tickCrashEngine(): void {
  const now = Date.now();
  const elapsedMs = now - crashEngine.phaseStartedAt;

  if (crashEngine.phase === 'betting') {
    // Keep syncing crashPoint from SCRIPT during betting so Admin edits take immediate effect
    const latest = getScriptSetting('crash').nextOutcome as ScriptOutcomeCrash;
    crashEngine.crashPoint = Math.max(1.01, roundMoney(Number(latest.crashPoint) || 2.0));
    crashEngine.roundCode = latest.roundCode || crashEngine.roundCode;

    if (elapsedMs >= CRASH_BETTING_MS) {
      // Lock & consume outcome from SCRIPT and advance next round's outcome
      const consumed = consumeAndAdvanceOutcome('crash') as ScriptOutcomeCrash;
      crashEngine.crashPoint = Math.max(1.01, roundMoney(Number(consumed.crashPoint) || 2.0));
      crashEngine.roundCode = consumed.roundCode || crashEngine.roundCode;
      crashEngine.phase = 'flying';
      crashEngine.phaseStartedAt = now;
      crashEngine.currentMultiplier = 1.0;
    }
  } else if (crashEngine.phase === 'flying') {
    const mult = calculateCrashMultiplierAtTime(elapsedMs / 1000);
    crashEngine.currentMultiplier = Math.min(mult, crashEngine.crashPoint);

    // Process auto-cashouts for live player bets
    for (const bet of crashEngine.bets) {
      if (!bet.cashedOut && bet.autoCashout && crashEngine.currentMultiplier >= bet.autoCashout && crashEngine.currentMultiplier <= crashEngine.crashPoint) {
        settleCrashCashout(bet, bet.autoCashout);
      }
    }

    // Ambient cashouts for realistic live table motion
    for (const ab of crashEngine.ambientBettors) {
      if (ab.odds === 0 && crashEngine.currentMultiplier >= 1.25 && Math.random() < 0.018) {
        ab.odds = roundMoney(crashEngine.currentMultiplier);
        ab.win = roundMoney(ab.bet * ab.odds);
      }
    }

    if (mult >= crashEngine.crashPoint) {
      crashEngine.currentMultiplier = crashEngine.crashPoint;
      crashEngine.phase = 'crashed';
      crashEngine.phaseStartedAt = now;
      crashEngine.history.unshift({
        roundCode: crashEngine.roundCode,
        crashPoint: crashEngine.crashPoint,
        timestamp: now,
      });
      if (crashEngine.history.length > 20) crashEngine.history.pop();

      // Record losses for uncashed bets
      for (const bet of crashEngine.bets) {
        if (!bet.cashedOut) {
          try {
            const rc = `${crashEngine.roundCode}-U${bet.userId}-S${bet.slot}-${crypto.randomInt(100, 999)}`;
            getDb()
              .prepare(`
                INSERT INTO GameRounds (round_code, game_slug, user_id, bet_amount, multiplier, payout_amount, outcome, summary, details_json)
                VALUES (?, 'crash', ?, ?, 0, 0, 'loss', ?, ?)
              `)
              .run(
                rc,
                bet.userId,
                bet.amount,
                `انفجرت الطيارة عند x${crashEngine.crashPoint.toFixed(2)}`,
                JSON.stringify({ crashPoint: crashEngine.crashPoint, slot: bet.slot })
              );
          } catch {
            // ignore duplicate
          }
        }
      }
    }
  } else if (crashEngine.phase === 'crashed') {
    if (elapsedMs >= CRASH_EXPLODED_MS) {
      startNextCrashRound();
    }
  }
}

setInterval(tickCrashEngine, 100);
startNextCrashRound();

// ============================================================
// PUBLIC & MEDIA ROUTES
// ============================================================
app.get('/api/public/media/:filename', (req: Request, res: Response) => {
  const filename = String(req.params.filename || '');
  // Public media is strictly restricted to brand/game/payment/avatar assets (never private receipts!)
  if (filename.startsWith('receipt-')) {
    res.status(403).json({ error: 'غير مصرح.' });
    return;
  }
  const fullPath = resolveSafeUploadPath(filename);
  if (!fullPath) {
    res.status(404).json({ error: 'الصورة غير موجودة.' });
    return;
  }
  res.sendFile(fullPath);
});

app.get('/api/public/config', (_req: Request, res: Response) => {
  const db = getDb();
  const announcements = db
    .prepare('SELECT id, title, body, is_active, created_at FROM Announcements WHERE is_active = 1 ORDER BY id DESC LIMIT 10')
    .all() as Array<{ id: number; title: string; body: string; is_active: number; created_at: string }>;
  res.json({
    brandName: getSetting('brand_name', 'JOBET'),
    logoUrl: getSetting('brand_logo_url', '') || null,
    supportNote: getSetting('support_note', ''),
    minDeposit: Math.max(MIN_DEPOSIT_EGP, Number(getSetting('min_deposit', '200')) || MIN_DEPOSIT_EGP),
    minWithdraw: Math.max(MIN_WITHDRAW_EGP, Number(getSetting('min_withdraw', '100')) || MIN_WITHDRAW_EGP),
    announcements: announcements.map((a) => ({
      id: a.id,
      title: a.title,
      body: a.body,
      isActive: Boolean(a.is_active),
      createdAt: a.created_at,
    })),
  });
});

app.get('/api/public/games', (_req: Request, res: Response) => {
  const db = getDb();
  const rows = db
    .prepare(`
      SELECT g.*, c.slug as category_slug, c.name as category_name,
             COALESCE(s.is_enabled, 1) as script_enabled
      FROM Games g
      JOIN GameCategories c ON c.id = g.category_id
      LEFT JOIN ScriptSettings s ON s.game_slug = g.slug
      WHERE g.is_active = 1
      ORDER BY g.sort_order ASC, g.id ASC
    `)
    .all() as Array<Record<string, unknown>>;

  res.json(
    rows.map((r) => ({
      id: r.id,
      slug: r.slug,
      name: r.name,
      subtitle: r.subtitle,
      categorySlug: r.category_slug,
      categoryName: r.category_name,
      imageUrl: r.image_url,
      maxMultiplierLabel: r.max_multiplier_label,
      rtpLabel: r.rtp_label,
      isPopular: Boolean(r.is_popular),
      isNew: Boolean(r.is_new),
      isActive: Boolean(r.is_active),
      sortOrder: r.sort_order,
      minBet: r.min_bet,
      maxBet: r.max_bet,
      scriptEnabled: Boolean(r.script_enabled),
    }))
  );
});

app.get('/api/public/payment-methods', (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  const rows = getDb()
    .prepare('SELECT * FROM PaymentMethods WHERE is_active = 1 ORDER BY sort_order ASC, id ASC')
    .all() as Array<Record<string, unknown>>;
  res.json(
    rows.map((r) => ({
      id: r.id,
      slug: r.slug,
      name: r.name,
      accountNumber: r.account_number,
      logoUrl: r.logo_url || null,
      badgeText: r.badge_text || '',
      instructions: r.instructions || '',
      minDeposit: Math.max(MIN_DEPOSIT_EGP, Number(r.min_deposit) || MIN_DEPOSIT_EGP),
      isActive: Boolean(r.is_active),
      sortOrder: r.sort_order,
    }))
  );
});

// ============================================================
// AUTH ROUTES
// ============================================================
app.get('/api/auth/me', (req: AuthedRequest, res: Response) => {
  res.json({ user: req.user || null });
});

app.post('/api/auth/register', (req: Request, res: Response) => {
  const fullName = String(req.body?.fullName || '').trim();
  const phone = normalizePhone(String(req.body?.phone || ''));
  const password = String(req.body?.password || '');
  const confirmPassword = String(req.body?.confirmPassword || '');

  if (fullName.length < 2) {
    res.status(400).json({ error: 'يرجى إدخال الاسم بشكل صحيح (حرفين على الأقل).' });
    return;
  }
  if (!isValidPhone(phone)) {
    res.status(400).json({ error: 'يرجى إدخال رقم هاتف صحيح.' });
    return;
  }
  if (password.length < 6) {
    res.status(400).json({ error: 'كلمة المرور يجب أن تكون 6 أحرف على الأقل.' });
    return;
  }
  if (password !== confirmPassword) {
    res.status(400).json({ error: 'كلمتا المرور غير متطابقتين.' });
    return;
  }

  const db = getDb();
  const existing = db.prepare('SELECT id FROM Users WHERE phone = ?').get(phone);
  if (existing) {
    res.status(409).json({ error: 'رقم الهاتف مسجل بالفعل. يرجى تسجيل الدخول.' });
    return;
  }

  const opening = Math.max(0, roundMoney(Number(getSetting('opening_balance', '0')) || 0));
  const passHash = hashPassword(password);
  const accNo = newAccountNumber();

  let newUserId = 0;
  withTransaction((txDb) => {
    const info = txDb
      .prepare('INSERT INTO Users (account_number, phone, full_name, password_hash, status) VALUES (?, ?, ?, ?, ?)')
      .run(accNo, phone, fullName, passHash, 'active');
    newUserId = Number(info.lastInsertRowid);
    txDb.prepare('INSERT INTO VirtualWallets (user_id, balance) VALUES (?, ?)').run(newUserId, opening);
    if (opening > 0) {
      txDb.prepare(`
        INSERT INTO VirtualTransactions (user_id, type, amount, balance_after, description)
        VALUES (?, 'adjustment', ?, ?, 'رصيد افتتاحي عند التسجيل')
      `).run(newUserId, opening, opening);
    }
    txDb.prepare('INSERT INTO Notifications (user_id, title, body) VALUES (?, ?, ?)').run(
      newUserId,
      'مرحباً بك في ' + getSetting('brand_name', 'JOBET'),
      `تم إنشاء حسابك بنجاح برقم حساب ${accNo}.`
    );
  });

  const token = generateSessionToken();
  const expiresAt = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();
  db.prepare('INSERT INTO Sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(
    hashSessionToken(token),
    newUserId,
    expiresAt
  );
  setSessionCookie(req, res, token);

  res.status(201).json({ user: loadPublicUser(newUserId) });
});

app.post('/api/auth/login', (req: Request, res: Response) => {
  const phone = normalizePhone(String(req.body?.phone || ''));
  const password = String(req.body?.password || '');
  if (!isValidPhone(phone) || !password) {
    res.status(400).json({ error: 'يرجى إدخال رقم الهاتف وكلمة المرور.' });
    return;
  }

  const db = getDb();
  const userRow = db
    .prepare('SELECT id, password_hash, status FROM Users WHERE phone = ?')
    .get(phone) as { id: number; password_hash: string; status: string } | undefined;

  if (!userRow || !verifyPassword(password, userRow.password_hash)) {
    res.status(401).json({ error: 'رقم الهاتف أو كلمة المرور غير صحيحة.' });
    return;
  }
  if (userRow.status !== 'active') {
    res.status(403).json({ error: 'هذا الحساب معطل حالياً. يرجى التواصل مع الدعم الفني.' });
    return;
  }

  const token = generateSessionToken();
  const expiresAt = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();
  db.prepare('INSERT INTO Sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(
    hashSessionToken(token),
    userRow.id,
    expiresAt
  );
  setSessionCookie(req, res, token);

  res.json({ user: loadPublicUser(userRow.id) });
});

app.post('/api/auth/logout', (req: AuthedRequest, res: Response) => {
  if (req.sessionTokenHash) {
    getDb().prepare('DELETE FROM Sessions WHERE token_hash = ?').run(req.sessionTokenHash);
  }
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

app.post('/api/auth/forgot', (req: Request, res: Response) => {
  const phone = normalizePhone(String(req.body?.phone || ''));
  const note = String(req.body?.note || '').trim().slice(0, 240);
  if (!isValidPhone(phone)) {
    res.status(400).json({ error: 'يرجى إدخال رقم هاتف صحيح.' });
    return;
  }
  const db = getDb();
  const user = db.prepare('SELECT id FROM Users WHERE phone = ?').get(phone) as { id: number } | undefined;
  db.prepare('INSERT INTO PasswordResets (phone, user_id, note, status) VALUES (?, ?, ?, ?)').run(
    phone,
    user ? user.id : null,
    note,
    'pending'
  );
  res.json({ ok: true, message: 'تم استلام طلب استعادة كلمة المرور وسيتم مراجعته والتواصل معك.' });
});

app.put('/api/auth/profile', requireAuth, (req: AuthedRequest, res: Response) => {
  const fullName = String(req.body?.fullName || '').trim();
  const avatarDataUrl = req.body?.avatarDataUrl ? String(req.body.avatarDataUrl) : null;
  if (fullName.length < 2) {
    res.status(400).json({ error: 'يرجى إدخال الاسم بشكل صحيح.' });
    return;
  }
  let avatarUrl = req.user!.avatarUrl;
  if (avatarDataUrl) {
    const saved = saveSafeImageDataUrl(avatarDataUrl, 'avatar');
    if ('error' in saved) {
      res.status(400).json({ error: saved.error });
      return;
    }
    avatarUrl = `/api/public/media/${saved.filename}`;
  }
  getDb()
    .prepare("UPDATE Users SET full_name = ?, avatar_url = ?, updated_at = datetime('now') WHERE id = ?")
    .run(fullName, avatarUrl, req.user!.id);
  res.json({ user: loadPublicUser(req.user!.id) });
});

app.post('/api/auth/change-password', requireAuth, (req: AuthedRequest, res: Response) => {
  const currentPassword = String(req.body?.currentPassword || '');
  const newPassword = String(req.body?.newPassword || '');
  const confirmPassword = String(req.body?.confirmPassword || '');
  if (!currentPassword || newPassword.length < 6) {
    res.status(400).json({ error: 'كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل.' });
    return;
  }
  if (newPassword !== confirmPassword) {
    res.status(400).json({ error: 'كلمتا المرور غير متطابقتين.' });
    return;
  }
  const db = getDb();
  const row = db.prepare('SELECT password_hash FROM Users WHERE id = ?').get(req.user!.id) as {
    password_hash: string;
  };
  if (!verifyPassword(currentPassword, row.password_hash)) {
    res.status(400).json({ error: 'كلمة المرور الحالية غير صحيحة.' });
    return;
  }
  db.prepare("UPDATE Users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?").run(
    hashPassword(newPassword),
    req.user!.id
  );
  res.json({ ok: true, message: 'تم تحديث كلمة المرور بنجاح.' });
});

// ============================================================
// FAVORITES, NOTIFICATIONS, SUPPORT, ACCOUNT HISTORY
// ============================================================
app.get('/api/favorites', requireAuth, (req: AuthedRequest, res: Response) => {
  const rows = getDb()
    .prepare('SELECT game_slug FROM Favorites WHERE user_id = ?')
    .all(req.user!.id) as Array<{ game_slug: string }>;
  res.json(rows.map((r) => r.game_slug));
});

app.post('/api/favorites/:slug', requireAuth, (req: AuthedRequest, res: Response) => {
  const slug = String(req.params.slug || '');
  const db = getDb();
  const exists = db
    .prepare('SELECT 1 FROM Favorites WHERE user_id = ? AND game_slug = ?')
    .get(req.user!.id, slug);
  if (exists) {
    db.prepare('DELETE FROM Favorites WHERE user_id = ? AND game_slug = ?').run(req.user!.id, slug);
    res.json({ favorited: false });
  } else {
    db.prepare('INSERT OR IGNORE INTO Favorites (user_id, game_slug) VALUES (?, ?)').run(req.user!.id, slug);
    res.json({ favorited: true });
  }
});

app.get('/api/notifications', requireAuth, (req: AuthedRequest, res: Response) => {
  const rows = getDb()
    .prepare(
      `SELECT id, user_id, title, body, is_read, created_at
       FROM Notifications
       WHERE user_id = ? OR user_id IS NULL
       ORDER BY id DESC LIMIT 40`
    )
    .all(req.user!.id) as Array<Record<string, unknown>>;
  res.json(
    rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      title: r.title,
      body: r.body,
      isRead: Boolean(r.is_read),
      createdAt: r.created_at,
    }))
  );
});

app.post('/api/notifications/:id/read', requireAuth, (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  getDb()
    .prepare('UPDATE Notifications SET is_read = 1 WHERE id = ? AND user_id = ?')
    .run(id, req.user!.id);
  res.json({ ok: true });
});

app.get('/api/account/rounds', requireAuth, (req: AuthedRequest, res: Response) => {
  const rows = getDb()
    .prepare(`
      SELECT r.id, r.game_slug, COALESCE(g.name, r.game_slug) as game_name,
             r.bet_amount, r.multiplier, r.payout_amount, r.outcome, r.summary, r.created_at
      FROM GameRounds r
      LEFT JOIN Games g ON g.slug = r.game_slug
      WHERE r.user_id = ?
      ORDER BY r.id DESC LIMIT 60
    `)
    .all(req.user!.id) as Array<Record<string, unknown>>;
  res.json(
    rows.map((r) => ({
      id: r.id,
      gameSlug: r.game_slug,
      gameName: r.game_name,
      betAmount: r.bet_amount,
      multiplier: r.multiplier,
      payoutAmount: r.payout_amount,
      outcome: r.outcome,
      summary: r.summary,
      createdAt: r.created_at,
    }))
  );
});

app.get('/api/support', requireAuth, (req: AuthedRequest, res: Response) => {
  const rows = getDb()
    .prepare('SELECT * FROM SupportTickets WHERE user_id = ? ORDER BY id DESC')
    .all(req.user!.id) as Array<Record<string, unknown>>;
  res.json(
    rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      subject: r.subject,
      message: r.message,
      adminReply: r.admin_reply,
      status: r.status,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }))
  );
});

app.post('/api/support', requireAuth, (req: AuthedRequest, res: Response) => {
  const subject = String(req.body?.subject || '').trim().slice(0, 120);
  const message = String(req.body?.message || '').trim().slice(0, 1500);
  if (subject.length < 2 || message.length < 4) {
    res.status(400).json({ error: 'يرجى كتابة عنوان ووصف واضح للطلب.' });
    return;
  }
  const info = getDb()
    .prepare('INSERT INTO SupportTickets (user_id, subject, message, status) VALUES (?, ?, ?, ?)')
    .run(req.user!.id, subject, message, 'open');
  res.status(201).json({ id: Number(info.lastInsertRowid), ok: true });
});

// ============================================================
// WALLET, DEPOSITS (MIN 200 EGP + 4 FIELDS), WITHDRAWALS
// ============================================================
app.get('/api/wallet/overview', requireAuth, (req: AuthedRequest, res: Response) => {
  const db = getDb();
  const deposits = db
    .prepare('SELECT * FROM VirtualDeposits WHERE user_id = ? ORDER BY id DESC LIMIT 40')
    .all(req.user!.id) as Array<Record<string, unknown>>;
  const withdrawals = db
    .prepare('SELECT * FROM VirtualWithdrawals WHERE user_id = ? ORDER BY id DESC LIMIT 40')
    .all(req.user!.id) as Array<Record<string, unknown>>;
  const transactions = db
    .prepare('SELECT * FROM VirtualTransactions WHERE user_id = ? ORDER BY id DESC LIMIT 60')
    .all(req.user!.id) as Array<Record<string, unknown>>;

  res.json({
    balance: req.user!.balance,
    minDeposit: Math.max(MIN_DEPOSIT_EGP, Number(getSetting('min_deposit', '200')) || MIN_DEPOSIT_EGP),
    minWithdraw: Math.max(MIN_WITHDRAW_EGP, Number(getSetting('min_withdraw', '100')) || MIN_WITHDRAW_EGP),
    deposits: deposits.map((d) => ({
      id: d.id,
      paymentMethodId: d.payment_method_id,
      paymentMethodName: d.payment_method_name,
      destinationNumber: d.destination_number,
      senderPhone: d.sender_phone,
      amount: d.amount,
      receiptPath: d.receipt_path,
      status: d.status,
      adminNote: d.admin_note,
      createdAt: d.created_at,
      reviewedAt: d.reviewed_at,
    })),
    withdrawals: withdrawals.map((w) => ({
      id: w.id,
      methodName: w.method_name,
      destinationPhone: w.destination_phone,
      amount: w.amount,
      status: w.status,
      adminNote: w.admin_note,
      createdAt: w.created_at,
      reviewedAt: w.reviewed_at,
    })),
    transactions: transactions.map((t) => ({
      id: t.id,
      type: t.type,
      amount: t.amount,
      balanceAfter: t.balance_after,
      description: t.description,
      referenceType: t.reference_type,
      referenceId: t.reference_id,
      createdAt: t.created_at,
    })),
  });
});

app.get('/api/wallet/receipt/:filename', requireAuth, (req: AuthedRequest, res: Response) => {
  const filename = String(req.params.filename || '');
  const db = getDb();
  const dep = db
    .prepare('SELECT user_id FROM VirtualDeposits WHERE receipt_path = ?')
    .get(filename) as { user_id: number } | undefined;
  if (!dep) {
    res.status(404).json({ error: 'الإيصال غير موجود.' });
    return;
  }
  if (dep.user_id !== req.user!.id && !req.user!.isAdmin) {
    res.status(403).json({ error: 'غير مصرح.' });
    return;
  }
  const fullPath = resolveSafeUploadPath(filename);
  if (!fullPath) {
    res.status(404).json({ error: 'ملف الصورة غير موجود.' });
    return;
  }
  res.sendFile(fullPath);
});

app.post('/api/wallet/deposits', requireAuth, (req: AuthedRequest, res: Response) => {
  const paymentMethodId = Number(req.body?.paymentMethodId);
  const senderPhone = normalizePhone(String(req.body?.senderPhone || ''));
  const amount = roundMoney(Number(req.body?.amount));
  const receiptDataUrl = String(req.body?.receiptDataUrl || '');

  const db = getDb();
  const method = db
    .prepare('SELECT * FROM PaymentMethods WHERE id = ? AND is_active = 1')
    .get(paymentMethodId) as
    | { id: number; name: string; account_number: string; min_deposit: number }
    | undefined;
  if (!method) {
    res.status(400).json({ error: 'يرجى اختيار وسيلة دفع صالحة.' });
    return;
  }

  const minAllowed = Math.max(MIN_DEPOSIT_EGP, Number(method.min_deposit) || MIN_DEPOSIT_EGP);
  const amountCheck = validateDepositAmount(amount, minAllowed);
  if (!amountCheck.ok) {
    res.status(400).json({ error: amountCheck.error });
    return;
  }

  if (senderPhone.length < 4 || senderPhone.length > 32) {
    res.status(400).json({ error: 'يرجى إدخال الرقم أو الحساب المحوّل منه بشكل صحيح.' });
    return;
  }

  if (!receiptDataUrl) {
    res.status(400).json({ error: 'يرجى إرفاق صورة إيصال التحويل.' });
    return;
  }
  const savedReceipt = saveSafeImageDataUrl(receiptDataUrl, 'receipt');
  if ('error' in savedReceipt) {
    res.status(400).json({ error: savedReceipt.error });
    return;
  }

  const info = db
    .prepare(`
      INSERT INTO VirtualDeposits
        (user_id, payment_method_id, payment_method_name, destination_number, sender_phone, amount, receipt_path, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')
    `)
    .run(
      req.user!.id,
      method.id,
      method.name,
      method.account_number,
      senderPhone,
      amount,
      savedReceipt.filename
    );

  createNotification(
    req.user!.id,
    'تم إرسال طلب الإيداع',
    `تم تسجيل طلب إيداع بمبلغ ${amount} ج.م عبر ${method.name} وجارٍ مراجعته.`
  );

  res.status(201).json({
    id: Number(info.lastInsertRowid),
    ok: true,
    message: 'تم إرسال طلب الإيداع بنجاح وجارٍ مراجعته.',
  });
});

app.post('/api/wallet/withdrawals', requireAuth, (req: AuthedRequest, res: Response) => {
  const methodName = String(req.body?.methodName || '').trim().slice(0, 60);
  const destinationPhone = normalizePhone(String(req.body?.destinationPhone || ''));
  const amount = roundMoney(Number(req.body?.amount));
  const minWithdraw = Math.max(MIN_WITHDRAW_EGP, Number(getSetting('min_withdraw', '100')) || MIN_WITHDRAW_EGP);

  if (!methodName) {
    res.status(400).json({ error: 'يرجى اختيار وسيلة السحب.' });
    return;
  }
  if (destinationPhone.length < 4 || destinationPhone.length > 32) {
    res.status(400).json({ error: 'يرجى إدخال رقم الهاتف أو الحساب المستلم.' });
    return;
  }
  if (!Number.isFinite(amount) || amount < minWithdraw) {
    res.status(400).json({ error: `الحد الأدنى للسحب هو ${minWithdraw} ج.م.` });
    return;
  }

  try {
    const result = withTransaction((txDb) => {
      const info = txDb
        .prepare(`
          INSERT INTO VirtualWithdrawals (user_id, method_name, destination_phone, amount, status)
          VALUES (?, ?, ?, ?, 'pending')
        `)
        .run(req.user!.id, methodName, destinationPhone, amount);
      const id = Number(info.lastInsertRowid);
      const newBalance = applyBalanceDelta(
        req.user!.id,
        -amount,
        'withdrawal',
        `طلب سحب #${id} عبر ${methodName} إلى ${destinationPhone}`,
        'withdrawal',
        id
      );
      createNotification(
        req.user!.id,
        'تم تسجيل طلب السحب',
        `تم حجز مبلغ ${amount} ج.م لطلب السحب رقم #${id} وجارٍ التنفيذ.`
      );
      return { id, newBalance };
    });
    res.status(201).json({ ok: true, ...result, message: 'تم إرسال طلب السحب بنجاح.' });
  } catch (err) {
    if ((err as Error).message === 'INSUFFICIENT_BALANCE') {
      res.status(400).json({ error: 'رصيدك غير كافٍ لإتمام طلب السحب.' });
      return;
    }
    res.status(500).json({ error: 'حدث خطأ أثناء تنفيذ الطلب.' });
  }
});

// ============================================================
// SCRIPT ENDPOINT (SINGLE PURPOSE: RETURN PRE-DETERMINED NEXT ROUND OUTCOME)
// ============================================================
app.get('/api/games/:slug/script', (req: Request, res: Response) => {
  const slug = String(req.params.slug || '') as GameSlug;
  if (!['crash', 'gems', 'dice', 'apple'].includes(slug)) {
    res.status(404).json({ error: 'اللعبة غير موجودة.' });
    return;
  }
  const setting = getScriptSetting(slug);
  if (!setting.isEnabled) {
    res.status(403).json({ error: 'زر SCRIPT غير متاح حالياً لهذه اللعبة.' });
    return;
  }
  res.json({ outcome: setting.nextOutcome });
});

// ============================================================
// GAME 1: CRASH (Spectator Mode works with 0 balance & logged out!)
// ============================================================
app.get('/api/games/crash/state', (req: AuthedRequest, res: Response) => {
  const now = Date.now();
  const elapsedMs = now - crashEngine.phaseStartedAt;
  const countdownRemainingMs =
    crashEngine.phase === 'betting' ? Math.max(0, CRASH_BETTING_MS - elapsedMs) : 0;

  const userBets = req.user
    ? crashEngine.bets.filter((b) => b.userId === req.user!.id).map((b) => ({
        slot: b.slot,
        amount: b.amount,
        autoCashout: b.autoCashout,
        cashedOut: b.cashedOut,
        cashoutMultiplier: b.cashoutMultiplier,
        payout: b.payout,
      }))
    : [];

  const liveList: CrashBettorDisplay[] = [
    ...crashEngine.bets.map((b) => ({
      username: b.usernameMasked,
      odds: b.cashedOut ? b.cashoutMultiplier : 0,
      bet: b.amount,
      win: b.payout,
      isUser: req.user ? b.userId === req.user.id : false,
    })),
    ...crashEngine.ambientBettors,
  ].sort((a, b) => b.bet - a.bet);

  const totalBetsAmount = roundMoney(liveList.reduce((acc, x) => acc + x.bet, 0));
  const totalWinAmount = roundMoney(liveList.reduce((acc, x) => acc + x.win, 0));

  res.json({
    roundNumber: crashEngine.roundNumber,
    roundCode: crashEngine.roundCode,
    phase: crashEngine.phase,
    elapsedMs,
    countdownRemainingMs,
    currentMultiplier: crashEngine.currentMultiplier,
    crashPoint: crashEngine.phase === 'crashed' ? crashEngine.crashPoint : null,
    history: crashEngine.history,
    userBets,
    bettors: liveList.slice(0, 16),
    stats: {
      totalBettors: 2400 + liveList.length * 14,
      totalBetsAmount: roundMoney(totalBetsAmount + 84500),
      totalWinAmount,
    },
    balance: req.user ? req.user.balance : 0,
    scriptEnabled: getScriptSetting('crash').isEnabled,
  });
});

app.post('/api/games/crash/bet', requireAuth, (req: AuthedRequest, res: Response) => {
  const slot = Number(req.body?.slot) === 1 ? 1 : 0;
  const amount = roundMoney(Number(req.body?.amount));
  const autoCashoutRaw = req.body?.autoCashout;
  const autoCashout =
    autoCashoutRaw !== null && autoCashoutRaw !== undefined && Number(autoCashoutRaw) >= 1.05
      ? roundMoney(Number(autoCashoutRaw))
      : null;

  if (crashEngine.phase !== 'betting') {
    res.status(400).json({ error: 'الجولة بدأت بالفعل. انتظر الجولة التالية.' });
    return;
  }
  const existing = crashEngine.bets.find((b) => b.userId === req.user!.id && b.slot === slot);
  if (existing) {
    res.status(400).json({ error: 'لديك رهان نشط بالفعل في هذه الخانة.' });
    return;
  }
  const check = validateBetAmount(amount, req.user!.balance, MIN_BET_EGP, 10000);
  if (!check.ok) {
    res.status(400).json({ error: check.error });
    return;
  }

  try {
    const newBalance = withTransaction(() =>
      applyBalanceDelta(
        req.user!.id,
        -amount,
        'bet',
        `رهان لعبة الطيارة ${crashEngine.roundCode} (خانة ${slot + 1})`,
        'game_crash',
        null
      )
    );
    crashEngine.bets.push({
      userId: req.user!.id,
      slot,
      usernameMasked: `${req.user!.phone.slice(0, 2)}*****${req.user!.phone.slice(-2)}`,
      amount,
      autoCashout,
      cashedOut: false,
      cashoutMultiplier: 0,
      payout: 0,
    });
    res.json({ ok: true, balance: newBalance });
  } catch (err) {
    if ((err as Error).message === 'INSUFFICIENT_BALANCE') {
      res.status(400).json({ error: 'رصيدك غير كافٍ.' });
      return;
    }
    res.status(500).json({ error: 'تعذر تسجيل الرهان.' });
  }
});

app.post('/api/games/crash/cashout', requireAuth, (req: AuthedRequest, res: Response) => {
  const slot = Number(req.body?.slot) === 1 ? 1 : 0;
  if (crashEngine.phase !== 'flying') {
    res.status(400).json({ error: 'لا يمكن السحب الآن.' });
    return;
  }
  const bet = crashEngine.bets.find((b) => b.userId === req.user!.id && b.slot === slot && !b.cashedOut);
  if (!bet) {
    res.status(400).json({ error: 'لا يوجد رهان نشط في هذه الخانة.' });
    return;
  }
  const mult = crashEngine.currentMultiplier;
  if (mult >= crashEngine.crashPoint) {
    res.status(400).json({ error: 'انفجرت الطيارة قبل تنفيذ السحب.' });
    return;
  }
  settleCrashCashout(bet, mult);
  const updated = loadPublicUser(req.user!.id);
  res.json({ ok: true, multiplier: mult, payout: bet.payout, balance: updated?.balance ?? 0 });
});

// ============================================================
// GAME 2: GEMS MINES (Strictly requires balance >= bet >= 1 EGP!)
// ============================================================
app.get('/api/games/gems/active', requireAuth, (req: AuthedRequest, res: Response) => {
  const row = getDb()
    .prepare(
      `SELECT id, round_code, bet_amount, state_json FROM ActiveGameSessions
       WHERE user_id = ? AND game_slug = 'gems' AND status = 'active' ORDER BY id DESC LIMIT 1`
    )
    .get(req.user!.id) as { id: number; round_code: string; bet_amount: number; state_json: string } | undefined;
  if (!row) {
    res.json({ active: null });
    return;
  }
  const state = JSON.parse(row.state_json) as { mineCount: number; revealed: number[]; mines: number[] };
  res.json({
    active: {
      sessionId: row.id,
      roundCode: row.round_code,
      betAmount: row.bet_amount,
      mineCount: state.mineCount,
      revealed: state.revealed,
      multiplier: calculateGemsMultiplier(state.mineCount, state.revealed.length),
    },
  });
});

app.post('/api/games/gems/start', requireAuth, (req: AuthedRequest, res: Response) => {
  const betAmount = roundMoney(Number(req.body?.betAmount));
  const mineCount = Math.max(1, Math.min(20, Math.floor(Number(req.body?.mineCount) || 3)));
  const check = validateBetAmount(betAmount, req.user!.balance, MIN_BET_EGP, 10000);
  if (!check.ok) {
    res.status(400).json({ error: check.error });
    return;
  }

  const db = getDb();
  const existing = db
    .prepare("SELECT id FROM ActiveGameSessions WHERE user_id = ? AND game_slug = 'gems' AND status = 'active'")
    .get(req.user!.id);
  if (existing) {
    res.status(400).json({ error: 'لديك جولة مفتوحة بالفعل. أكملها أو اسحب الربح أولاً.' });
    return;
  }

  try {
    const outcome = consumeAndAdvanceOutcome('gems', mineCount) as ScriptOutcomeGems;
    const roundCode = `${outcome.roundCode}-${crypto.randomInt(100, 999)}`;
    const result = withTransaction((txDb) => {
      const balance = applyBalanceDelta(
        req.user!.id,
        -betAmount,
        'bet',
        `رهان Gems Mines (${mineCount} ألغام)`,
        'game_gems',
        null
      );
      const state = {
        mineCount: outcome.mineCount,
        mines: outcome.mines,
        revealed: [] as number[],
      };
      const info = txDb
        .prepare(`
          INSERT INTO ActiveGameSessions (user_id, game_slug, round_code, bet_amount, state_json, status)
          VALUES (?, 'gems', ?, ?, ?, 'active')
        `)
        .run(req.user!.id, roundCode, betAmount, JSON.stringify(state));
      return { sessionId: Number(info.lastInsertRowid), balance, mineCount: outcome.mineCount, roundCode };
    });
    res.json({ ok: true, ...result });
  } catch (err) {
    if ((err as Error).message === 'INSUFFICIENT_BALANCE') {
      res.status(400).json({ error: 'رصيدك غير كافٍ.' });
      return;
    }
    res.status(500).json({ error: 'تعذر بدء الجولة.' });
  }
});

app.post('/api/games/gems/pick', requireAuth, (req: AuthedRequest, res: Response) => {
  const sessionId = Number(req.body?.sessionId);
  const index = Math.floor(Number(req.body?.index));
  if (!Number.isInteger(index) || index < 0 || index >= GEMS_GRID_SIZE) {
    res.status(400).json({ error: 'خانة غير صالحة.' });
    return;
  }

  const db = getDb();
  const row = db
    .prepare(
      `SELECT id, round_code, bet_amount, state_json FROM ActiveGameSessions
       WHERE id = ? AND user_id = ? AND game_slug = 'gems' AND status = 'active'`
    )
    .get(sessionId, req.user!.id) as { id: number; round_code: string; bet_amount: number; state_json: string } | undefined;
  if (!row) {
    res.status(404).json({ error: 'لا توجد جولة نشطة.' });
    return;
  }

  const state = JSON.parse(row.state_json) as { mineCount: number; mines: number[]; revealed: number[] };
  if (state.revealed.includes(index)) {
    res.status(400).json({ error: 'تم فتح هذه الخانة بالفعل.' });
    return;
  }

  const hitMine = state.mines.includes(index);
  if (hitMine) {
    withTransaction((txDb) => {
      txDb.prepare("UPDATE ActiveGameSessions SET status = 'settled', updated_at = datetime('now') WHERE id = ?").run(row.id);
      txDb.prepare(`
        INSERT INTO GameRounds (round_code, game_slug, user_id, bet_amount, multiplier, payout_amount, outcome, summary, details_json)
        VALUES (?, 'gems', ?, ?, 0, 0, 'loss', ?, ?)
      `).run(
        row.round_code,
        req.user!.id,
        row.bet_amount,
        `انفجر لغم بعد ${state.revealed.length} جواهر`,
        JSON.stringify({ mines: state.mines, revealed: [...state.revealed, index] })
      );
    });
    res.json({
      hitMine: true,
      index,
      mines: state.mines,
      revealed: [...state.revealed, index],
      status: 'lost',
      balance: loadPublicUser(req.user!.id)?.balance ?? 0,
    });
    return;
  }

  state.revealed.push(index);
  const mult = calculateGemsMultiplier(state.mineCount, state.revealed.length);
  const maxSafe = GEMS_GRID_SIZE - state.mineCount;

  if (state.revealed.length >= maxSafe) {
    const payout = roundMoney(row.bet_amount * mult);
    const balance = withTransaction((txDb) => {
      txDb.prepare("UPDATE ActiveGameSessions SET status = 'settled', state_json = ?, updated_at = datetime('now') WHERE id = ?").run(
        JSON.stringify(state),
        row.id
      );
      const b = applyBalanceDelta(
        req.user!.id,
        payout,
        'win',
        `فوز كامل Gems Mines بمعامل x${mult.toFixed(2)}`,
        'game_gems',
        row.id
      );
      txDb.prepare(`
        INSERT INTO GameRounds (round_code, game_slug, user_id, bet_amount, multiplier, payout_amount, outcome, summary, details_json)
        VALUES (?, 'gems', ?, ?, ?, ?, 'win', ?, ?)
      `).run(
        row.round_code,
        req.user!.id,
        row.bet_amount,
        mult,
        payout,
        `تم كشف جميع الجواهر (${state.revealed.length})`,
        JSON.stringify({ mines: state.mines, revealed: state.revealed })
      );
      return b;
    });
    res.json({
      hitMine: false,
      index,
      revealed: state.revealed,
      mines: state.mines,
      multiplier: mult,
      payout,
      status: 'won',
      balance,
    });
    return;
  }

  db.prepare("UPDATE ActiveGameSessions SET state_json = ?, updated_at = datetime('now') WHERE id = ?").run(
    JSON.stringify(state),
    row.id
  );
  res.json({
    hitMine: false,
    index,
    revealed: state.revealed,
    multiplier: mult,
    potentialWin: roundMoney(row.bet_amount * mult),
    status: 'playing',
  });
});

app.post('/api/games/gems/cashout', requireAuth, (req: AuthedRequest, res: Response) => {
  const sessionId = Number(req.body?.sessionId);
  const db = getDb();
  const row = db
    .prepare(
      `SELECT id, round_code, bet_amount, state_json FROM ActiveGameSessions
       WHERE id = ? AND user_id = ? AND game_slug = 'gems' AND status = 'active'`
    )
    .get(sessionId, req.user!.id) as { id: number; round_code: string; bet_amount: number; state_json: string } | undefined;
  if (!row) {
    res.status(404).json({ error: 'لا توجد جولة نشطة.' });
    return;
  }
  const state = JSON.parse(row.state_json) as { mineCount: number; mines: number[]; revealed: number[] };
  if (state.revealed.length === 0) {
    res.status(400).json({ error: 'افتح جوهرة واحدة على الأقل قبل السحب.' });
    return;
  }
  const mult = calculateGemsMultiplier(state.mineCount, state.revealed.length);
  const payout = roundMoney(row.bet_amount * mult);
  const balance = withTransaction((txDb) => {
    txDb.prepare("UPDATE ActiveGameSessions SET status = 'settled', updated_at = datetime('now') WHERE id = ?").run(row.id);
    const b = applyBalanceDelta(
      req.user!.id,
      payout,
      'win',
      `سحب ربح Gems Mines بمعامل x${mult.toFixed(2)}`,
      'game_gems',
      row.id
    );
    txDb.prepare(`
      INSERT INTO GameRounds (round_code, game_slug, user_id, bet_amount, multiplier, payout_amount, outcome, summary, details_json)
      VALUES (?, 'gems', ?, ?, ?, ?, 'cashout', ?, ?)
    `).run(
      row.round_code,
      req.user!.id,
      row.bet_amount,
      mult,
      payout,
      `سحب عند x${mult.toFixed(2)} بعد ${state.revealed.length} جواهر`,
      JSON.stringify({ mines: state.mines, revealed: state.revealed })
    );
    return b;
  });
  res.json({ ok: true, mines: state.mines, multiplier: mult, payout, balance });
});

// ============================================================
// GAME 3: DICE (Strictly requires balance >= bet >= 1 EGP!)
// ============================================================
app.get('/api/games/dice/history', requireAuth, (req: AuthedRequest, res: Response) => {
  const rows = getDb()
    .prepare(
      `SELECT id, bet_amount, multiplier, payout_amount, outcome, summary, details_json, created_at
       FROM GameRounds WHERE user_id = ? AND game_slug = 'dice' ORDER BY id DESC LIMIT 12`
    )
    .all(req.user!.id) as Array<Record<string, unknown>>;
  res.json(
    rows.map((r) => ({
      id: r.id,
      betAmount: r.bet_amount,
      multiplier: r.multiplier,
      payoutAmount: r.payout_amount,
      outcome: r.outcome,
      summary: r.summary,
      details: JSON.parse(String(r.details_json || '{}')),
      createdAt: r.created_at,
    }))
  );
});

app.post('/api/games/dice/roll', requireAuth, (req: AuthedRequest, res: Response) => {
  const betAmount = roundMoney(Number(req.body?.betAmount));
  const choice = String(req.body?.choice || '') as DiceBetChoice;
  if (!['under7', 'equal7', 'over7'].includes(choice)) {
    res.status(400).json({ error: 'اختر نوع الرهان: أقل من 7 أو يساوي 7 أو أكبر من 7.' });
    return;
  }
  const check = validateBetAmount(betAmount, req.user!.balance, MIN_BET_EGP, 10000);
  if (!check.ok) {
    res.status(400).json({ error: check.error });
    return;
  }

  try {
    const outcome = consumeAndAdvanceOutcome('dice') as ScriptOutcomeDice;
    const evalRes = evaluateDiceBet(outcome.die1, outcome.die2, choice);
    const payout = evalRes.won ? roundMoney(betAmount * evalRes.multiplier) : 0;
    const roundCode = `${outcome.roundCode}-${crypto.randomInt(100, 999)}`;

    const balance = withTransaction((txDb) => {
      let b = applyBalanceDelta(
        req.user!.id,
        -betAmount,
        'bet',
        `رهان لعبة النرد (${choice === 'under7' ? 'أقل من 7' : choice === 'equal7' ? 'يساوي 7' : 'أكبر من 7'})`,
        'game_dice',
        null
      );
      if (payout > 0) {
        b = applyBalanceDelta(
          req.user!.id,
          payout,
          'win',
          `ربح لعبة النرد مجموع ${evalRes.total} (x${evalRes.multiplier})`,
          'game_dice',
          null
        );
      }
      txDb.prepare(`
        INSERT INTO GameRounds (round_code, game_slug, user_id, bet_amount, multiplier, payout_amount, outcome, summary, details_json)
        VALUES (?, 'dice', ?, ?, ?, ?, ?, ?, ?)
      `).run(
        roundCode,
        req.user!.id,
        betAmount,
        evalRes.multiplier,
        payout,
        evalRes.won ? 'win' : 'loss',
        `النرد: ${outcome.die1} + ${outcome.die2} = ${evalRes.total}`,
        JSON.stringify({ die1: outcome.die1, die2: outcome.die2, total: evalRes.total, choice })
      );
      return b;
    });

    res.json({
      ok: true,
      die1: outcome.die1,
      die2: outcome.die2,
      total: evalRes.total,
      won: evalRes.won,
      multiplier: evalRes.multiplier,
      payout,
      balance,
      roundCode,
    });
  } catch (err) {
    if ((err as Error).message === 'INSUFFICIENT_BALANCE') {
      res.status(400).json({ error: 'رصيدك غير كافٍ.' });
      return;
    }
    res.status(500).json({ error: 'تعذر تنفيذ الجولة.' });
  }
});

// ============================================================
// GAME 4: APPLE OF FORTUNE (Strictly requires balance >= bet >= 1 EGP!)
// ============================================================
app.get('/api/games/apple/active', requireAuth, (req: AuthedRequest, res: Response) => {
  const row = getDb()
    .prepare(
      `SELECT id, round_code, bet_amount, state_json FROM ActiveGameSessions
       WHERE user_id = ? AND game_slug = 'apple' AND status = 'active' ORDER BY id DESC LIMIT 1`
    )
    .get(req.user!.id) as { id: number; round_code: string; bet_amount: number; state_json: string } | undefined;
  if (!row) {
    res.json({ active: null });
    return;
  }
  const state = JSON.parse(row.state_json) as {
    currentRow: number;
    picks: Array<{ row: number; col: number; badCols: number[]; safe: boolean }>;
  };
  res.json({
    active: {
      sessionId: row.id,
      roundCode: row.round_code,
      betAmount: row.bet_amount,
      currentRow: state.currentRow,
      picks: state.picks,
      multiplier: getAppleMultiplier(state.currentRow),
    },
  });
});

app.post('/api/games/apple/start', requireAuth, (req: AuthedRequest, res: Response) => {
  const betAmount = roundMoney(Number(req.body?.betAmount));
  const check = validateBetAmount(betAmount, req.user!.balance, MIN_BET_EGP, 10000);
  if (!check.ok) {
    res.status(400).json({ error: check.error });
    return;
  }
  const db = getDb();
  const existing = db
    .prepare("SELECT id FROM ActiveGameSessions WHERE user_id = ? AND game_slug = 'apple' AND status = 'active'")
    .get(req.user!.id);
  if (existing) {
    res.status(400).json({ error: 'لديك جولة مفتوحة بالفعل. أكملها أو اسحب الربح أولاً.' });
    return;
  }

  try {
    const outcome = consumeAndAdvanceOutcome('apple') as ScriptOutcomeApple;
    const roundCode = `${outcome.roundCode}-${crypto.randomInt(100, 999)}`;
    const result = withTransaction((txDb) => {
      const balance = applyBalanceDelta(
        req.user!.id,
        -betAmount,
        'bet',
        `رهان Apple Of Fortune`,
        'game_apple',
        null
      );
      const state = {
        badColsByRow: outcome.badColsByRow,
        currentRow: 0,
        picks: [] as Array<{ row: number; col: number; badCols: number[]; safe: boolean }>,
      };
      const info = txDb
        .prepare(`
          INSERT INTO ActiveGameSessions (user_id, game_slug, round_code, bet_amount, state_json, status)
          VALUES (?, 'apple', ?, ?, ?, 'active')
        `)
        .run(req.user!.id, roundCode, betAmount, JSON.stringify(state));
      return { sessionId: Number(info.lastInsertRowid), balance, roundCode };
    });
    res.json({ ok: true, ...result });
  } catch (err) {
    if ((err as Error).message === 'INSUFFICIENT_BALANCE') {
      res.status(400).json({ error: 'رصيدك غير كافٍ.' });
      return;
    }
    res.status(500).json({ error: 'تعذر بدء الجولة.' });
  }
});

app.post('/api/games/apple/pick', requireAuth, (req: AuthedRequest, res: Response) => {
  const sessionId = Number(req.body?.sessionId);
  const col = Math.floor(Number(req.body?.col));
  if (!Number.isInteger(col) || col < 0 || col >= APPLE_COLS) {
    res.status(400).json({ error: 'اختيار غير صالح.' });
    return;
  }
  const db = getDb();
  const row = db
    .prepare(
      `SELECT id, round_code, bet_amount, state_json FROM ActiveGameSessions
       WHERE id = ? AND user_id = ? AND game_slug = 'apple' AND status = 'active'`
    )
    .get(sessionId, req.user!.id) as { id: number; round_code: string; bet_amount: number; state_json: string } | undefined;
  if (!row) {
    res.status(404).json({ error: 'لا توجد جولة نشطة.' });
    return;
  }
  const state = JSON.parse(row.state_json) as {
    badColsByRow: number[][];
    currentRow: number;
    picks: Array<{ row: number; col: number; badCols: number[]; safe: boolean }>;
  };
  const rIdx = state.currentRow;
  const badCols = state.badColsByRow[rIdx] || [0];
  const isBad = badCols.includes(col);
  state.picks.push({ row: rIdx, col, badCols, safe: !isBad });

  if (isBad) {
    withTransaction((txDb) => {
      txDb.prepare("UPDATE ActiveGameSessions SET status = 'settled', state_json = ?, updated_at = datetime('now') WHERE id = ?").run(
        JSON.stringify(state),
        row.id
      );
      txDb.prepare(`
        INSERT INTO GameRounds (round_code, game_slug, user_id, bet_amount, multiplier, payout_amount, outcome, summary, details_json)
        VALUES (?, 'apple', ?, ?, 0, 0, 'loss', ?, ?)
      `).run(
        row.round_code,
        req.user!.id,
        row.bet_amount,
        `تفاحة فاسدة في الصف ${rIdx + 1}`,
        JSON.stringify({ picks: state.picks, badColsByRow: state.badColsByRow })
      );
    });
    res.json({
      status: 'lost',
      row: rIdx,
      col,
      badCols,
      picks: state.picks,
      badColsByRow: state.badColsByRow,
      balance: loadPublicUser(req.user!.id)?.balance ?? 0,
    });
    return;
  }

  state.currentRow += 1;
  const mult = getAppleMultiplier(state.currentRow);

  if (state.currentRow >= APPLE_ROWS) {
    const payout = roundMoney(row.bet_amount * mult);
    const balance = withTransaction((txDb) => {
      txDb.prepare("UPDATE ActiveGameSessions SET status = 'settled', state_json = ?, updated_at = datetime('now') WHERE id = ?").run(
        JSON.stringify(state),
        row.id
      );
      const b = applyBalanceDelta(
        req.user!.id,
        payout,
        'win',
        `فوز قمة Apple Of Fortune بمعامل x${mult}`,
        'game_apple',
        row.id
      );
      txDb.prepare(`
        INSERT INTO GameRounds (round_code, game_slug, user_id, bet_amount, multiplier, payout_amount, outcome, summary, details_json)
        VALUES (?, 'apple', ?, ?, ?, ?, 'win', ?, ?)
      `).run(
        row.round_code,
        req.user!.id,
        row.bet_amount,
        mult,
        payout,
        `اجتياز جميع الصفوف الـ 10`,
        JSON.stringify({ picks: state.picks })
      );
      return b;
    });
    res.json({
      status: 'won',
      row: rIdx,
      col,
      badCols,
      currentRow: state.currentRow,
      picks: state.picks,
      multiplier: mult,
      payout,
      balance,
    });
    return;
  }

  db.prepare("UPDATE ActiveGameSessions SET state_json = ?, updated_at = datetime('now') WHERE id = ?").run(
    JSON.stringify(state),
    row.id
  );
  res.json({
    status: 'playing',
    row: rIdx,
    col,
    badCols,
    currentRow: state.currentRow,
    picks: state.picks,
    multiplier: mult,
    potentialWin: roundMoney(row.bet_amount * mult),
  });
});

app.post('/api/games/apple/cashout', requireAuth, (req: AuthedRequest, res: Response) => {
  const sessionId = Number(req.body?.sessionId);
  const db = getDb();
  const row = db
    .prepare(
      `SELECT id, round_code, bet_amount, state_json FROM ActiveGameSessions
       WHERE id = ? AND user_id = ? AND game_slug = 'apple' AND status = 'active'`
    )
    .get(sessionId, req.user!.id) as { id: number; round_code: string; bet_amount: number; state_json: string } | undefined;
  if (!row) {
    res.status(404).json({ error: 'لا توجد جولة نشطة.' });
    return;
  }
  const state = JSON.parse(row.state_json) as {
    badColsByRow: number[][];
    currentRow: number;
    picks: Array<{ row: number; col: number; badCols: number[]; safe: boolean }>;
  };
  if (state.currentRow <= 0) {
    res.status(400).json({ error: 'اختر صفاً واحداً على الأقل قبل السحب.' });
    return;
  }
  const mult = getAppleMultiplier(state.currentRow);
  const payout = roundMoney(row.bet_amount * mult);
  const balance = withTransaction((txDb) => {
    txDb.prepare("UPDATE ActiveGameSessions SET status = 'settled', updated_at = datetime('now') WHERE id = ?").run(row.id);
    const b = applyBalanceDelta(
      req.user!.id,
      payout,
      'win',
      `سحب Apple Of Fortune عند الصف ${state.currentRow} (x${mult})`,
      'game_apple',
      row.id
    );
    txDb.prepare(`
      INSERT INTO GameRounds (round_code, game_slug, user_id, bet_amount, multiplier, payout_amount, outcome, summary, details_json)
      VALUES (?, 'apple', ?, ?, ?, ?, 'cashout', ?, ?)
    `).run(
      row.round_code,
      req.user!.id,
      row.bet_amount,
      mult,
      payout,
      `سحب عند الصف ${state.currentRow} بمعامل x${mult}`,
      JSON.stringify({ picks: state.picks })
    );
    return b;
  });
  res.json({ ok: true, multiplier: mult, payout, balance, badColsByRow: state.badColsByRow });
});

// ============================================================
// INDEPENDENT ADMIN DASHBOARD API
// ============================================================
app.get('/api/admin/overview', requireAdmin(), (_req: Request, res: Response) => {
  const db = getDb();
  const totalUsers = (db.prepare('SELECT COUNT(*) as c FROM Users').get() as { c: number }).c;
  const activeUsers = (db.prepare("SELECT COUNT(*) as c FROM Users WHERE status = 'active'").get() as { c: number }).c;
  const newUsersToday = (
    db.prepare("SELECT COUNT(*) as c FROM Users WHERE date(created_at) = date('now')").get() as { c: number }
  ).c;
  const totalGames = (db.prepare('SELECT COUNT(*) as c FROM Games').get() as { c: number }).c;
  const totalRounds = (db.prepare('SELECT COUNT(*) as c FROM GameRounds').get() as { c: number }).c;
  const totalBalance = (db.prepare('SELECT COALESCE(SUM(balance), 0) as s FROM VirtualWallets').get() as { s: number }).s;
  const pendingDeposits = (
    db.prepare("SELECT COUNT(*) as c FROM VirtualDeposits WHERE status = 'pending'").get() as { c: number }
  ).c;
  const pendingWithdrawals = (
    db.prepare("SELECT COUNT(*) as c FROM VirtualWithdrawals WHERE status = 'pending'").get() as { c: number }
  ).c;
  const openTickets = (
    db.prepare("SELECT COUNT(*) as c FROM SupportTickets WHERE status = 'open'").get() as { c: number }
  ).c;
  const activePaymentMethods = (
    db.prepare('SELECT COUNT(*) as c FROM PaymentMethods WHERE is_active = 1').get() as { c: number }
  ).c;
  const pendingResets = (
    db.prepare("SELECT COUNT(*) as c FROM PasswordResets WHERE status = 'pending'").get() as { c: number }
  ).c;

  res.json({
    totalUsers,
    activeUsers,
    newUsersToday,
    totalGames,
    totalRounds,
    totalBalance: roundMoney(totalBalance),
    pendingDeposits,
    pendingWithdrawals,
    openTickets,
    activePaymentMethods,
    pendingResets,
  });
});

// Admin Payment Methods CRUD
app.get('/api/admin/payment-methods', requireAdmin('manage_payments'), (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  const rows = getDb()
    .prepare('SELECT * FROM PaymentMethods ORDER BY sort_order ASC, id ASC')
    .all() as Array<Record<string, unknown>>;
  res.json(
    rows.map((r) => ({
      id: r.id,
      slug: r.slug,
      name: r.name,
      accountNumber: r.account_number,
      logoUrl: r.logo_url || null,
      badgeText: r.badge_text || '',
      instructions: r.instructions || '',
      minDeposit: Math.max(MIN_DEPOSIT_EGP, Number(r.min_deposit) || MIN_DEPOSIT_EGP),
      isActive: Boolean(r.is_active),
      sortOrder: r.sort_order,
    }))
  );
});

app.post('/api/admin/payment-methods', requireAdmin('manage_payments'), (req: AuthedRequest, res: Response) => {
  const name = String(req.body?.name || '').trim().slice(0, 60);
  const accountNumber = String(req.body?.accountNumber || '').trim().slice(0, 80);
  const badgeText = String(req.body?.badgeText || '').trim().slice(0, 16);
  const instructions = String(req.body?.instructions || '').trim().slice(0, 300);
  const minDeposit = Math.max(MIN_DEPOSIT_EGP, roundMoney(Number(req.body?.minDeposit) || MIN_DEPOSIT_EGP));
  const sortOrder = Math.floor(Number(req.body?.sortOrder) || 10);
  const isActive = req.body?.isActive === false ? 0 : 1;
  let logoUrl: string | null = req.body?.logoUrl ? String(req.body.logoUrl) : null;

  if (!name || !accountNumber) {
    res.status(400).json({ error: 'يرجى إدخال اسم وسيلة الدفع والرقم المحوّل إليه.' });
    return;
  }
  if (req.body?.logoDataUrl) {
    const saved = saveSafeImageDataUrl(String(req.body.logoDataUrl), 'pay');
    if ('error' in saved) {
      res.status(400).json({ error: saved.error });
      return;
    }
    logoUrl = `/api/public/media/${saved.filename}`;
  } else if (!isSafeImageUrl(logoUrl)) {
    logoUrl = null;
  }
  const slug = `pm-${Date.now()}-${crypto.randomInt(100, 999)}`;
  const info = getDb()
    .prepare(`
      INSERT INTO PaymentMethods (slug, name, account_number, logo_url, badge_text, instructions, min_deposit, is_active, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(slug, name, accountNumber, logoUrl, badgeText, instructions, minDeposit, isActive, sortOrder);
  writeAuditLog(req.user!.id, 'CREATE_PAYMENT_METHOD', 'PaymentMethod', Number(info.lastInsertRowid), `إضافة وسيلة دفع: ${name}`);
  res.status(201).json({ ok: true, id: Number(info.lastInsertRowid) });
});

app.put('/api/admin/payment-methods/:id', requireAdmin('manage_payments'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const db = getDb();
  const existing = db.prepare('SELECT * FROM PaymentMethods WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'وسيلة الدفع غير موجودة.' });
    return;
  }
  const name = req.body?.name !== undefined ? String(req.body.name).trim().slice(0, 60) : String(existing.name);
  const accountNumber =
    req.body?.accountNumber !== undefined
      ? String(req.body.accountNumber).trim().slice(0, 80)
      : String(existing.account_number);
  const badgeText =
    req.body?.badgeText !== undefined ? String(req.body.badgeText).trim().slice(0, 16) : String(existing.badge_text || '');
  const instructions =
    req.body?.instructions !== undefined
      ? String(req.body.instructions).trim().slice(0, 300)
      : String(existing.instructions || '');
  const minDeposit = Math.max(
    MIN_DEPOSIT_EGP,
    roundMoney(req.body?.minDeposit !== undefined ? Number(req.body.minDeposit) : Number(existing.min_deposit))
  );
  const sortOrder =
    req.body?.sortOrder !== undefined ? Math.floor(Number(req.body.sortOrder) || 0) : Number(existing.sort_order);
  const isActive = req.body?.isActive !== undefined ? (req.body.isActive ? 1 : 0) : Number(existing.is_active);
  let logoUrl = existing.logo_url ? String(existing.logo_url) : null;

  if (!name || !accountNumber) {
    res.status(400).json({ error: 'اسم الوسيلة والرقم مطلوبان.' });
    return;
  }
  if (req.body?.logoDataUrl) {
    const saved = saveSafeImageDataUrl(String(req.body.logoDataUrl), 'pay');
    if ('error' in saved) {
      res.status(400).json({ error: saved.error });
      return;
    }
    logoUrl = `/api/public/media/${saved.filename}`;
  } else if (req.body?.clearLogo) {
    logoUrl = null;
  }

  db.prepare(`
    UPDATE PaymentMethods
    SET name = ?, account_number = ?, logo_url = ?, badge_text = ?, instructions = ?, min_deposit = ?, is_active = ?, sort_order = ?
    WHERE id = ?
  `).run(name, accountNumber, logoUrl, badgeText, instructions, minDeposit, isActive, sortOrder, id);
  writeAuditLog(req.user!.id, 'UPDATE_PAYMENT_METHOD', 'PaymentMethod', id, `تعديل وسيلة دفع: ${name} (${accountNumber})`);
  res.json({ ok: true });
});

app.delete('/api/admin/payment-methods/:id', requireAdmin('manage_payments'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const row = getDb().prepare('SELECT name FROM PaymentMethods WHERE id = ?').get(id) as { name: string } | undefined;
  if (!row) {
    res.status(404).json({ error: 'وسيلة الدفع غير موجودة.' });
    return;
  }
  getDb().prepare('DELETE FROM PaymentMethods WHERE id = ?').run(id);
  writeAuditLog(req.user!.id, 'DELETE_PAYMENT_METHOD', 'PaymentMethod', id, `حذف وسيلة دفع: ${row.name}`);
  res.json({ ok: true });
});

// Admin Deposit & Withdrawal Reviews
app.get('/api/admin/deposits', requireAdmin('manage_wallet'), (_req: Request, res: Response) => {
  const rows = getDb()
    .prepare(`
      SELECT d.*, u.full_name as user_name, u.phone as user_phone, u.account_number as account_number
      FROM VirtualDeposits d
      JOIN Users u ON u.id = d.user_id
      ORDER BY CASE d.status WHEN 'pending' THEN 0 ELSE 1 END, d.id DESC
      LIMIT 120
    `)
    .all() as Array<Record<string, unknown>>;
  res.json(
    rows.map((d) => ({
      id: d.id,
      userId: d.user_id,
      userName: d.user_name,
      userPhone: d.user_phone,
      accountNumber: d.account_number,
      paymentMethodId: d.payment_method_id,
      paymentMethodName: d.payment_method_name,
      destinationNumber: d.destination_number,
      senderPhone: d.sender_phone,
      amount: d.amount,
      receiptPath: d.receipt_path,
      status: d.status,
      adminNote: d.admin_note,
      createdAt: d.created_at,
      reviewedAt: d.reviewed_at,
    }))
  );
});

app.post('/api/admin/deposits/:id/review', requireAdmin('manage_wallet'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const decision = String(req.body?.decision || '');
  const adminNote = String(req.body?.adminNote || '').trim().slice(0, 240);
  if (!['approved', 'rejected'].includes(decision)) {
    res.status(400).json({ error: 'قرار غير صالح.' });
    return;
  }

  try {
    withTransaction((txDb) => {
      const dep = txDb.prepare('SELECT * FROM VirtualDeposits WHERE id = ?').get(id) as
        | { id: number; user_id: number; amount: number; status: string; payment_method_name: string }
        | undefined;
      if (!dep) throw new Error('NOT_FOUND');
      if (dep.status !== 'pending') throw new Error('ALREADY_REVIEWED');

      txDb.prepare(
        "UPDATE VirtualDeposits SET status = ?, admin_note = ?, reviewed_by = ?, reviewed_at = datetime('now') WHERE id = ?"
      ).run(decision, adminNote || null, req.user!.id, id);

      if (decision === 'approved') {
        applyBalanceDelta(
          dep.user_id,
          dep.amount,
          'deposit',
          `قبول إيداع #${id} عبر ${dep.payment_method_name}`,
          'deposit',
          id
        );
        createNotification(
          dep.user_id,
          'تم قبول الإيداع',
          `تم إضافة ${dep.amount} ج.م إلى رصيدك (طلب #${id}).${adminNote ? ' ملاحظة: ' + adminNote : ''}`
        );
      } else {
        createNotification(
          dep.user_id,
          'تم رفض طلب الإيداع',
          `تم رفض طلب الإيداع رقم #${id}.${adminNote ? ' السبب: ' + adminNote : ''}`
        );
      }
      writeAuditLog(
        req.user!.id,
        decision === 'approved' ? 'APPROVE_DEPOSIT' : 'REJECT_DEPOSIT',
        'Deposit',
        id,
        `${decision} مبلغ ${dep.amount} ج.م`
      );
    });
    res.json({ ok: true });
  } catch (err) {
    const msg = (err as Error).message;
    if (msg === 'NOT_FOUND') res.status(404).json({ error: 'الطلب غير موجود.' });
    else if (msg === 'ALREADY_REVIEWED') res.status(400).json({ error: 'تمت مراجعة هذا الطلب بالفعل.' });
    else res.status(500).json({ error: 'تعذر معالجة الطلب.' });
  }
});

app.get('/api/admin/withdrawals', requireAdmin('manage_wallet'), (_req: Request, res: Response) => {
  const rows = getDb()
    .prepare(`
      SELECT w.*, u.full_name as user_name, u.phone as user_phone, u.account_number as account_number
      FROM VirtualWithdrawals w
      JOIN Users u ON u.id = w.user_id
      ORDER BY CASE w.status WHEN 'pending' THEN 0 ELSE 1 END, w.id DESC
      LIMIT 120
    `)
    .all() as Array<Record<string, unknown>>;
  res.json(
    rows.map((w) => ({
      id: w.id,
      userId: w.user_id,
      userName: w.user_name,
      userPhone: w.user_phone,
      accountNumber: w.account_number,
      methodName: w.method_name,
      destinationPhone: w.destination_phone,
      amount: w.amount,
      status: w.status,
      adminNote: w.admin_note,
      createdAt: w.created_at,
      reviewedAt: w.reviewed_at,
    }))
  );
});

app.post('/api/admin/withdrawals/:id/review', requireAdmin('manage_wallet'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const decision = String(req.body?.decision || '');
  const adminNote = String(req.body?.adminNote || '').trim().slice(0, 240);
  if (!['approved', 'rejected'].includes(decision)) {
    res.status(400).json({ error: 'قرار غير صالح.' });
    return;
  }

  try {
    withTransaction((txDb) => {
      const wd = txDb.prepare('SELECT * FROM VirtualWithdrawals WHERE id = ?').get(id) as
        | { id: number; user_id: number; amount: number; status: string; method_name: string }
        | undefined;
      if (!wd) throw new Error('NOT_FOUND');
      if (wd.status !== 'pending') throw new Error('ALREADY_REVIEWED');

      txDb.prepare(
        "UPDATE VirtualWithdrawals SET status = ?, admin_note = ?, reviewed_by = ?, reviewed_at = datetime('now') WHERE id = ?"
      ).run(decision, adminNote || null, req.user!.id, id);

      if (decision === 'rejected') {
        applyBalanceDelta(
          wd.user_id,
          wd.amount,
          'refund',
          `استرداد مبلغ طلب سحب مرفوض #${id}`,
          'withdrawal',
          id
        );
        createNotification(
          wd.user_id,
          'تم رفض طلب السحب واسترداد المبلغ',
          `تم رفض طلب السحب #${id} وإرجاع ${wd.amount} ج.م إلى رصيدك.${adminNote ? ' السبب: ' + adminNote : ''}`
        );
      } else {
        createNotification(
          wd.user_id,
          'تم قبول طلب السحب',
          `تم تنفيذ طلب السحب رقم #${id} بمبلغ ${wd.amount} ج.م عبر ${wd.method_name}.`
        );
      }
      writeAuditLog(
        req.user!.id,
        decision === 'approved' ? 'APPROVE_WITHDRAWAL' : 'REJECT_WITHDRAWAL',
        'Withdrawal',
        id,
        `${decision} مبلغ ${wd.amount} ج.م`
      );
    });
    res.json({ ok: true });
  } catch (err) {
    const msg = (err as Error).message;
    if (msg === 'NOT_FOUND') res.status(404).json({ error: 'الطلب غير موجود.' });
    else if (msg === 'ALREADY_REVIEWED') res.status(400).json({ error: 'تمت مراجعة هذا الطلب بالفعل.' });
    else res.status(500).json({ error: 'تعذر معالجة الطلب.' });
  }
});

// Admin Users Management
app.get('/api/admin/users', requireAdmin('manage_users'), (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  const q = String(req.query.q || '').trim();
  const db = getDb();
  let rows: Array<Record<string, unknown>>;
  if (q) {
    const pattern = `%${q}%`;
    rows = db
      .prepare(`
        SELECT u.id, u.account_number, u.phone, u.full_name, u.status, u.created_at,
               COALESCE(w.balance, 0) as balance,
               (SELECT r.slug FROM Admins a JOIN Roles r ON r.id = a.role_id WHERE a.user_id = u.id AND a.is_active = 1) as admin_role
        FROM Users u
        LEFT JOIN VirtualWallets w ON w.user_id = u.id
        WHERE u.phone LIKE ? OR u.full_name LIKE ? OR u.account_number LIKE ?
        ORDER BY u.id DESC LIMIT 100
      `)
      .all(pattern, pattern, pattern) as Array<Record<string, unknown>>;
  } else {
    rows = db
      .prepare(`
        SELECT u.id, u.account_number, u.phone, u.full_name, u.status, u.created_at,
               COALESCE(w.balance, 0) as balance,
               (SELECT r.slug FROM Admins a JOIN Roles r ON r.id = a.role_id WHERE a.user_id = u.id AND a.is_active = 1) as admin_role
        FROM Users u
        LEFT JOIN VirtualWallets w ON w.user_id = u.id
        ORDER BY u.id DESC LIMIT 100
      `)
      .all() as Array<Record<string, unknown>>;
  }
  res.json(
    rows.map((u) => ({
      id: u.id,
      accountNumber: u.account_number,
      phone: u.phone,
      fullName: u.full_name,
      status: u.status,
      balance: roundMoney(Number(u.balance) || 0),
      adminRole: u.admin_role || null,
      createdAt: u.created_at,
    }))
  );
});

app.get('/api/admin/users/:id', requireAdmin('manage_users'), (req: Request, res: Response) => {
  const userId = Number(req.params.id);
  const user = loadPublicUser(userId);
  if (!user) {
    res.status(404).json({ error: 'المستخدم غير موجود.' });
    return;
  }
  const db = getDb();
  const transactions = db
    .prepare('SELECT * FROM VirtualTransactions WHERE user_id = ? ORDER BY id DESC LIMIT 25')
    .all(userId);
  const rounds = db
    .prepare('SELECT * FROM GameRounds WHERE user_id = ? ORDER BY id DESC LIMIT 25')
    .all(userId);
  res.json({ user, transactions, rounds });
});

app.patch('/api/admin/users/:id', requireAdmin('manage_users'), (req: AuthedRequest, res: Response) => {
  const userId = Number(req.params.id);
  const db = getDb();
  const target = db.prepare('SELECT * FROM Users WHERE id = ?').get(userId) as
    | { id: number; phone: string; full_name: string; status: string }
    | undefined;
  if (!target) {
    res.status(404).json({ error: 'المستخدم غير موجود.' });
    return;
  }
  const fullName = req.body?.fullName !== undefined ? String(req.body.fullName).trim() : target.full_name;
  const status = req.body?.status === 'disabled' ? 'disabled' : req.body?.status === 'active' ? 'active' : target.status;
  if (target.phone === SUPER_ADMIN_PHONE && status === 'disabled') {
    res.status(400).json({ error: 'لا يمكن تعطيل حساب المدير الرئيسي.' });
    return;
  }
  db.prepare("UPDATE Users SET full_name = ?, status = ?, updated_at = datetime('now') WHERE id = ?").run(
    fullName,
    status,
    userId
  );
  if (status === 'disabled') {
    db.prepare('DELETE FROM Sessions WHERE user_id = ?').run(userId);
  }
  writeAuditLog(req.user!.id, 'UPDATE_USER', 'User', userId, `تعديل ${fullName} (${status})`);
  res.json({ ok: true });
});

app.post('/api/admin/users/:id/reset-password', requireAdmin('manage_users'), (req: AuthedRequest, res: Response) => {
  const userId = Number(req.params.id);
  const newPassword = String(req.body?.newPassword || '');
  if (newPassword.length < 6) {
    res.status(400).json({ error: 'كلمة المرور يجب أن تكون 6 أحرف على الأقل.' });
    return;
  }
  getDb()
    .prepare("UPDATE Users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?")
    .run(hashPassword(newPassword), userId);
  getDb().prepare("UPDATE PasswordResets SET status = 'resolved' WHERE user_id = ? AND status = 'pending'").run(userId);
  writeAuditLog(req.user!.id, 'RESET_PASSWORD', 'User', userId, 'إعادة تعيين كلمة المرور');
  res.json({ ok: true });
});

app.post('/api/admin/users/:id/balance', requireAdmin('manage_wallet'), (req: AuthedRequest, res: Response) => {
  const userId = Number(req.params.id);
  const mode = String(req.body?.mode || 'set');
  const amount = roundMoney(Number(req.body?.amount));
  const rawReason = String(req.body?.reason || '').trim().slice(0, 200);

  if (mode === 'set') {
    if (!Number.isFinite(amount) || amount < 0) {
      res.status(400).json({ error: 'أدخل رصيداً صحيحاً (0 أو أكثر).' });
      return;
    }
  } else if (!Number.isFinite(amount) || amount <= 0) {
    res.status(400).json({ error: 'أدخل مبلغاً صحيحاً أكبر من 0.' });
    return;
  }

  const reason =
    rawReason ||
    (mode === 'set'
      ? 'تحديد الرصيد من الإدارة'
      : mode === 'deduct'
      ? 'خصم رصيد من الإدارة'
      : 'إضافة رصيد من الإدارة');

  try {
    const result = withTransaction(() => {
      const targetUser = getDb().prepare('SELECT id FROM Users WHERE id = ?').get(userId) as
        | { id: number }
        | undefined;
      if (!targetUser) {
        throw new Error('USER_NOT_FOUND');
      }

      const db = getDb();
      db.prepare('INSERT OR IGNORE INTO VirtualWallets (user_id, balance) VALUES (?, 0)').run(userId);
      const walletRow = db.prepare('SELECT balance FROM VirtualWallets WHERE user_id = ?').get(userId) as {
        balance: number;
      };
      const currentBalance = roundMoney(walletRow.balance);
      const delta =
        mode === 'set'
          ? roundMoney(amount - currentBalance)
          : mode === 'deduct'
          ? -amount
          : amount;

      if (delta === 0) {
        return { balance: currentBalance, delta: 0 };
      }

      const actionLabel =
        mode === 'set'
          ? `تحديد الرصيد إلى ${amount} ج.م`
          : `${delta > 0 ? 'إضافة' : 'خصم'} رصيد ${Math.abs(delta)} ج.م`;

      const b = applyBalanceDelta(
        userId,
        delta,
        'adjustment',
        `${actionLabel} (${reason})`,
        'admin',
        req.user!.id
      );
      createNotification(
        userId,
        mode === 'set' ? 'تم تحديث رصيدك' : delta > 0 ? 'تم إضافة رصيد' : 'تم تعديل الرصيد',
        mode === 'set'
          ? `تم تحديد رصيدك إلى ${amount} ج.م. ${rawReason ? `السبب: ${rawReason}` : ''}`.trim()
          : `${delta > 0 ? 'تم إضافة' : 'تم خصم'} ${Math.abs(delta)} ج.م. ${rawReason ? `السبب: ${rawReason}` : ''}`.trim()
      );
      writeAuditLog(
        req.user!.id,
        mode === 'set' ? 'SET_BALANCE' : 'ADJUST_BALANCE',
        'User',
        userId,
        mode === 'set'
          ? `تحديد الرصيد من ${currentBalance} إلى ${amount} ج.م - ${reason}`
          : `${delta > 0 ? '+' : ''}${delta} ج.م - ${reason}`
      );
      return { balance: b, delta };
    });
    res.json({ ok: true, balance: result.balance, delta: result.delta });
  } catch (err) {
    const code = (err as Error).message;
    if (code === 'USER_NOT_FOUND') {
      res.status(404).json({ error: 'المستخدم غير موجود.' });
      return;
    }
    if (code === 'INSUFFICIENT_BALANCE') {
      res.status(400).json({ error: 'الرصيد الحالي أقل من المبلغ المراد خصمه.' });
      return;
    }
    res.status(500).json({ error: 'تعذر تعديل الرصيد.' });
  }
});

// Admin Games Management
app.get('/api/admin/games', requireAdmin('manage_games'), (_req: Request, res: Response) => {
  const rows = getDb()
    .prepare(`
      SELECT g.*, c.slug as category_slug, c.name as category_name,
             COALESCE(s.is_enabled, 1) as script_enabled
      FROM Games g
      JOIN GameCategories c ON c.id = g.category_id
      LEFT JOIN ScriptSettings s ON s.game_slug = g.slug
      ORDER BY g.sort_order ASC, g.id ASC
    `)
    .all() as Array<Record<string, unknown>>;
  res.json(
    rows.map((r) => ({
      id: r.id,
      slug: r.slug,
      name: r.name,
      subtitle: r.subtitle,
      categorySlug: r.category_slug,
      categoryName: r.category_name,
      imageUrl: r.image_url,
      maxMultiplierLabel: r.max_multiplier_label,
      rtpLabel: r.rtp_label,
      isPopular: Boolean(r.is_popular),
      isNew: Boolean(r.is_new),
      isActive: Boolean(r.is_active),
      sortOrder: r.sort_order,
      minBet: r.min_bet,
      maxBet: r.max_bet,
      scriptEnabled: Boolean(r.script_enabled),
    }))
  );
});

app.put('/api/admin/games/:id', requireAdmin('manage_games'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const db = getDb();
  const game = db.prepare('SELECT * FROM Games WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!game) {
    res.status(404).json({ error: 'اللعبة غير موجودة.' });
    return;
  }
  const name = req.body?.name !== undefined ? String(req.body.name).trim().slice(0, 60) : String(game.name);
  const subtitle = req.body?.subtitle !== undefined ? String(req.body.subtitle).trim().slice(0, 60) : String(game.subtitle);
  const maxMult =
    req.body?.maxMultiplierLabel !== undefined
      ? String(req.body.maxMultiplierLabel).trim().slice(0, 20)
      : String(game.max_multiplier_label);
  const sortOrder = req.body?.sortOrder !== undefined ? Math.floor(Number(req.body.sortOrder) || 0) : Number(game.sort_order);
  const isActive = req.body?.isActive !== undefined ? (req.body.isActive ? 1 : 0) : Number(game.is_active);
  const isPopular = req.body?.isPopular !== undefined ? (req.body.isPopular ? 1 : 0) : Number(game.is_popular);
  const isNew = req.body?.isNew !== undefined ? (req.body.isNew ? 1 : 0) : Number(game.is_new);
  let imageUrl = String(game.image_url);

  if (req.body?.imageDataUrl) {
    const saved = saveSafeImageDataUrl(String(req.body.imageDataUrl), 'game');
    if ('error' in saved) {
      res.status(400).json({ error: saved.error });
      return;
    }
    imageUrl = `/api/public/media/${saved.filename}`;
  }
  db.prepare(`
    UPDATE Games
    SET name = ?, subtitle = ?, max_multiplier_label = ?, sort_order = ?, is_active = ?, is_popular = ?, is_new = ?, image_url = ?
    WHERE id = ?
  `).run(name, subtitle, maxMult, sortOrder, isActive, isPopular, isNew, imageUrl, id);
  writeAuditLog(req.user!.id, 'UPDATE_GAME', 'Game', id, `تحديث اللعبة ${name}`);
  res.json({ ok: true });
});

// Admin SCRIPT Engine Management
app.get('/api/admin/scripts', requireAdmin('manage_script'), (_req: Request, res: Response) => {
  const slugs: GameSlug[] = ['crash', 'gems', 'dice', 'apple'];
  res.json(
    slugs.map((slug) => {
      const s = getScriptSetting(slug);
      return {
        gameSlug: slug,
        isEnabled: s.isEnabled,
        nextOutcome: s.nextOutcome,
        updatedAt: s.updatedAt,
      };
    })
  );
});

app.put('/api/admin/scripts/:slug', requireAdmin('manage_script'), (req: AuthedRequest, res: Response) => {
  const slug = String(req.params.slug || '') as GameSlug;
  if (!['crash', 'gems', 'dice', 'apple'].includes(slug)) {
    res.status(400).json({ error: 'لعبة غير صالحة.' });
    return;
  }
  const current = getScriptSetting(slug);
  const isEnabled = req.body?.isEnabled !== undefined ? Boolean(req.body.isEnabled) : current.isEnabled;
  let nextOutcome = current.nextOutcome;

  if (req.body?.nextOutcome && typeof req.body.nextOutcome === 'object') {
    const incoming = req.body.nextOutcome;
    if (slug === 'crash') {
      const cp = Math.max(1.01, Math.min(1000, roundMoney(Number(incoming.crashPoint) || 2.0)));
      nextOutcome = {
        gameSlug: 'crash',
        crashPoint: cp,
        roundCode: (current.nextOutcome as ScriptOutcomeCrash).roundCode || `CR-${crypto.randomInt(10000, 99999)}`,
      } as ScriptOutcomeCrash;
    } else if (slug === 'dice') {
      const d1 = Math.max(1, Math.min(6, Math.floor(Number(incoming.die1) || 1)));
      const d2 = Math.max(1, Math.min(6, Math.floor(Number(incoming.die2) || 1)));
      nextOutcome = {
        gameSlug: 'dice',
        die1: d1,
        die2: d2,
        total: d1 + d2,
        roundCode: (current.nextOutcome as ScriptOutcomeDice).roundCode || `DC-${crypto.randomInt(10000, 99999)}`,
      } as ScriptOutcomeDice;
    } else if (slug === 'gems') {
      const rawMines: unknown[] = Array.isArray(incoming.mines) ? incoming.mines : [];
      const cleanMines: number[] = Array.from(
        new Set<number>(rawMines.map((n) => Math.floor(Number(n))).filter((n) => Number.isFinite(n) && n >= 0 && n < 25))
      ).sort((a, b) => a - b);
      if (cleanMines.length < 1 || cleanMines.length > 20) {
        res.status(400).json({ error: 'اختر من 1 إلى 20 لغم داخل الشبكة.' });
        return;
      }
      nextOutcome = {
        gameSlug: 'gems',
        mineCount: cleanMines.length,
        mines: cleanMines,
        roundCode: (current.nextOutcome as ScriptOutcomeGems).roundCode || `GM-${crypto.randomInt(10000, 99999)}`,
      } as ScriptOutcomeGems;
    } else if (slug === 'apple') {
      const rows: unknown[] = Array.isArray(incoming.badColsByRow) ? incoming.badColsByRow : [];
      if (rows.length !== APPLE_ROWS) {
        res.status(400).json({ error: 'يجب تحديد الـ 10 صفوف كاملة.' });
        return;
      }
      const cleanRows = rows.map((row, idx: number) => {
        const arr: unknown[] = Array.isArray(row) ? row : [];
        const unique: number[] = Array.from(
          new Set<number>(arr.map((n) => Math.floor(Number(n))).filter((n) => Number.isFinite(n) && n >= 0 && n < APPLE_COLS))
        ).sort((a, b) => a - b);
        const requiredBad = APPLE_BAD_COUNT_BY_ROW[idx];
        return unique.length > 0 && unique.length < APPLE_COLS ? unique : Array.from({ length: requiredBad }, (_, k) => k);
      });
      nextOutcome = {
        gameSlug: 'apple',
        badColsByRow: cleanRows,
        roundCode: (current.nextOutcome as ScriptOutcomeApple).roundCode || `AP-${crypto.randomInt(10000, 99999)}`,
      } as ScriptOutcomeApple;
    }
  }

  setScriptSetting(slug, isEnabled, nextOutcome);
  writeAuditLog(req.user!.id, 'UPDATE_SCRIPT', 'Script', slug, `تحديث إعدادات SCRIPT (${isEnabled ? 'مفعل' : 'متوقف'})`);
  res.json({ ok: true, isEnabled, nextOutcome });
});

app.post('/api/admin/scripts/:slug/randomize', requireAdmin('manage_script'), (req: AuthedRequest, res: Response) => {
  const slug = String(req.params.slug || '') as GameSlug;
  if (!['crash', 'gems', 'dice', 'apple'].includes(slug)) {
    res.status(400).json({ error: 'لعبة غير صالحة.' });
    return;
  }
  const current = getScriptSetting(slug);
  const mineCount = slug === 'gems' ? Math.max(1, Math.min(20, Number(req.body?.mineCount) || (current.nextOutcome as ScriptOutcomeGems).mineCount || 3)) : 3;
  const fresh = generateOutcomeForGame(slug, mineCount);
  setScriptSetting(slug, current.isEnabled, fresh);
  writeAuditLog(req.user!.id, 'RANDOMIZE_SCRIPT', 'Script', slug, 'توليد نتيجة جولة جديدة');
  res.json({ ok: true, nextOutcome: fresh });
});

// Admin Support Tickets & Password Resets
app.get('/api/admin/support', requireAdmin('manage_support'), (_req: Request, res: Response) => {
  const rows = getDb()
    .prepare(`
      SELECT t.*, u.full_name as user_name, u.phone as user_phone
      FROM SupportTickets t
      JOIN Users u ON u.id = t.user_id
      ORDER BY CASE t.status WHEN 'open' THEN 0 WHEN 'answered' THEN 1 ELSE 2 END, t.id DESC
    `)
    .all() as Array<Record<string, unknown>>;
  res.json(
    rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      userName: r.user_name,
      userPhone: r.user_phone,
      subject: r.subject,
      message: r.message,
      adminReply: r.admin_reply,
      status: r.status,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }))
  );
});

app.post('/api/admin/support/:id/reply', requireAdmin('manage_support'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const reply = String(req.body?.reply || '').trim().slice(0, 1500);
  const status = req.body?.status === 'closed' ? 'closed' : 'answered';
  const db = getDb();
  const ticket = db.prepare('SELECT user_id, subject FROM SupportTickets WHERE id = ?').get(id) as
    | { user_id: number; subject: string }
    | undefined;
  if (!ticket) {
    res.status(404).json({ error: 'التذكرة غير موجودة.' });
    return;
  }
  db.prepare("UPDATE SupportTickets SET admin_reply = ?, status = ?, updated_at = datetime('now') WHERE id = ?").run(
    reply || null,
    status,
    id
  );
  if (reply) {
    createNotification(ticket.user_id, `رد على تذكرة: ${ticket.subject}`, reply);
  }
  writeAuditLog(req.user!.id, 'REPLY_TICKET', 'SupportTicket', id, `حالة: ${status}`);
  res.json({ ok: true });
});

app.get('/api/admin/password-resets', requireAdmin('manage_users'), (_req: Request, res: Response) => {
  const rows = getDb()
    .prepare('SELECT * FROM PasswordResets ORDER BY CASE status WHEN \'pending\' THEN 0 ELSE 1 END, id DESC LIMIT 50')
    .all();
  res.json(rows);
});

app.patch('/api/admin/password-resets/:id', requireAdmin('manage_users'), (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const status = req.body?.status === 'resolved' ? 'resolved' : 'dismissed';
  getDb().prepare('UPDATE PasswordResets SET status = ? WHERE id = ?').run(status, id);
  res.json({ ok: true });
});

// Admin Brand & Content
app.put('/api/admin/brand', requireAdmin('manage_content'), (req: AuthedRequest, res: Response) => {
  const brandName = String(req.body?.brandName || '').trim().slice(0, 32);
  const supportNote = String(req.body?.supportNote || '').trim().slice(0, 300);
  const openingBalance =
    req.body?.openingBalance !== undefined
      ? Math.max(0, roundMoney(Number(req.body.openingBalance) || 0))
      : Math.max(0, roundMoney(Number(getSetting('opening_balance', '0')) || 0));
  const minDeposit = Math.max(MIN_DEPOSIT_EGP, roundMoney(Number(req.body?.minDeposit) || MIN_DEPOSIT_EGP));
  const minWithdraw = Math.max(MIN_WITHDRAW_EGP, roundMoney(Number(req.body?.minWithdraw) || MIN_WITHDRAW_EGP));

  if (brandName) setSetting('brand_name', brandName);
  setSetting('support_note', supportNote);
  setSetting('opening_balance', String(openingBalance));
  setSetting('min_deposit', String(minDeposit));
  setSetting('min_withdraw', String(minWithdraw));

  if (req.body?.clearLogo) {
    setSetting('brand_logo_url', '');
  } else if (req.body?.logoDataUrl) {
    const saved = saveSafeImageDataUrl(String(req.body.logoDataUrl), 'brand');
    if ('error' in saved) {
      res.status(400).json({ error: saved.error });
      return;
    }
    setSetting('brand_logo_url', `/api/public/media/${saved.filename}`);
  }
  writeAuditLog(req.user!.id, 'UPDATE_BRAND', 'Settings', 'brand', `تحديث هوية المنصة: ${brandName}`);
  res.json({
    ok: true,
    brandName: getSetting('brand_name'),
    logoUrl: getSetting('brand_logo_url') || null,
  });
});

app.get('/api/admin/announcements', requireAdmin('manage_content'), (_req: Request, res: Response) => {
  const rows = getDb().prepare('SELECT * FROM Announcements ORDER BY id DESC').all();
  res.json(rows);
});

app.post('/api/admin/announcements', requireAdmin('manage_content'), (req: AuthedRequest, res: Response) => {
  const title = String(req.body?.title || '').trim().slice(0, 100);
  const body = String(req.body?.body || '').trim().slice(0, 400);
  if (!title || !body) {
    res.status(400).json({ error: 'العنوان والنص مطلوبان.' });
    return;
  }
  const info = getDb().prepare('INSERT INTO Announcements (title, body, is_active) VALUES (?, ?, 1)').run(title, body);
  writeAuditLog(req.user!.id, 'CREATE_ANNOUNCEMENT', 'Announcement', Number(info.lastInsertRowid), title);
  res.status(201).json({ ok: true, id: Number(info.lastInsertRowid) });
});

app.delete('/api/admin/announcements/:id', requireAdmin('manage_content'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  getDb().prepare('DELETE FROM Announcements WHERE id = ?').run(id);
  writeAuditLog(req.user!.id, 'DELETE_ANNOUNCEMENT', 'Announcement', id, 'حذف إعلان');
  res.json({ ok: true });
});

app.post('/api/admin/notifications', requireAdmin('manage_content'), (req: AuthedRequest, res: Response) => {
  const title = String(req.body?.title || '').trim().slice(0, 100);
  const body = String(req.body?.body || '').trim().slice(0, 400);
  const phone = req.body?.phone ? normalizePhone(String(req.body.phone)) : '';
  if (!title || !body) {
    res.status(400).json({ error: 'العنوان ونص الإشعار مطلوبان.' });
    return;
  }
  let targetUserId: number | null = null;
  if (phone) {
    const u = getDb().prepare('SELECT id FROM Users WHERE phone = ?').get(phone) as { id: number } | undefined;
    if (!u) {
      res.status(404).json({ error: 'رقم الهاتف غير موجود.' });
      return;
    }
    targetUserId = u.id;
  }
  createNotification(targetUserId, title, body);
  writeAuditLog(req.user!.id, 'SEND_NOTIFICATION', 'Notification', targetUserId ?? 'ALL', title);
  res.json({ ok: true });
});

// Admin Roles, Sub-Admins & Audit Logs
app.get('/api/admin/roles', requireAdmin('manage_admins'), (_req: Request, res: Response) => {
  const db = getDb();
  const roles = db.prepare('SELECT * FROM Roles ORDER BY id ASC').all();
  const admins = db
    .prepare(`
      SELECT a.id, u.id as user_id, u.full_name, u.phone, r.slug as role_slug, r.name as role_name, a.is_active, a.created_at
      FROM Admins a
      JOIN Users u ON u.id = a.user_id
      JOIN Roles r ON r.id = a.role_id
      ORDER BY a.id ASC
    `)
    .all();
  res.json({ roles, admins });
});

app.post('/api/admin/admins', requireAdmin('manage_admins'), (req: AuthedRequest, res: Response) => {
  const phone = normalizePhone(String(req.body?.phone || ''));
  const roleSlug = String(req.body?.roleSlug || '');
  const db = getDb();
  const user = db.prepare('SELECT id, full_name FROM Users WHERE phone = ?').get(phone) as
    | { id: number; full_name: string }
    | undefined;
  if (!user) {
    res.status(404).json({ error: 'لا يوجد حساب مسجل بهذا الرقم.' });
    return;
  }
  const role = db.prepare('SELECT id, name FROM Roles WHERE slug = ?').get(roleSlug) as
    | { id: number; name: string }
    | undefined;
  if (!role) {
    res.status(400).json({ error: 'الصلاحية المحددة غير صالحة.' });
    return;
  }
  db.prepare(`
    INSERT INTO Admins (user_id, role_id, is_active) VALUES (?, ?, 1)
    ON CONFLICT(user_id) DO UPDATE SET role_id = excluded.role_id, is_active = 1
  `).run(user.id, role.id);
  writeAuditLog(req.user!.id, 'ASSIGN_ADMIN', 'Admin', user.id, `تعيين ${user.full_name} كـ ${role.name}`);
  res.json({ ok: true });
});

app.delete('/api/admin/admins/:id', requireAdmin('manage_admins'), (req: AuthedRequest, res: Response) => {
  const id = Number(req.params.id);
  const db = getDb();
  const row = db
    .prepare('SELECT a.id, u.phone FROM Admins a JOIN Users u ON u.id = a.user_id WHERE a.id = ?')
    .get(id) as { id: number; phone: string } | undefined;
  if (!row) {
    res.status(404).json({ error: 'السجل غير موجود.' });
    return;
  }
  if (row.phone === SUPER_ADMIN_PHONE) {
    res.status(400).json({ error: 'لا يمكن إزالة صلاحية المدير الرئيسي.' });
    return;
  }
  db.prepare('DELETE FROM Admins WHERE id = ?').run(id);
  writeAuditLog(req.user!.id, 'REMOVE_ADMIN', 'Admin', id, `إزالة صلاحيات ${row.phone}`);
  res.json({ ok: true });
});

app.get('/api/admin/audit-logs', requireAdmin('manage_admins'), (_req: Request, res: Response) => {
  const rows = getDb()
    .prepare(`
      SELECT l.*, u.full_name as admin_name, u.phone as admin_phone
      FROM AuditLogs l
      LEFT JOIN Users u ON u.id = l.admin_user_id
      ORDER BY l.id DESC LIMIT 120
    `)
    .all();
  res.json(rows);
});

// ============================================================
// VITE DEV / PRODUCTION STATIC MOUNT
// ============================================================
const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

async function startServer() {
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (req: Request, res: Response) => {
        if (req.path.startsWith('/api/')) {
          res.status(404).json({ error: 'المسار غير موجود.' });
          return;
        }
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`JOBET Server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

// Keep estimateCrashDurationSec referenced cleanly if needed
void estimateCrashDurationSec;
void generateCrashOutcome;
void generateGemsOutcome;
void generateDiceOutcome;
void generateAppleOutcome;
