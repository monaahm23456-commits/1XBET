import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { hashPassword } from './security.ts';

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const DB_PATH = path.resolve(DATA_DIR, 'jobet.sqlite');

export const SUPER_ADMIN_PHONE = '01155504937';

let dbInstance: DatabaseSync | null = null;

function openAndCheckDatabase(): DatabaseSync {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  try {
    db.exec('PRAGMA journal_mode = DELETE;');
    db.exec('PRAGMA synchronous = FULL;');
    db.exec('PRAGMA foreign_keys = ON;');
    db.exec('PRAGMA busy_timeout = 5000;');
    const check = db.prepare('PRAGMA integrity_check;').get() as { integrity_check?: string } | undefined;
    if (check && check.integrity_check !== 'ok') {
      throw new Error('Integrity check failed');
    }
    return db;
  } catch (err) {
    console.warn('Database integrity issue detected, recreating clean database file...', err);
    try {
      db.close();
    } catch {
      // ignore close errors
    }
    const backupPath = `${DB_PATH}.corrupt-${Date.now()}`;
    try {
      if (fs.existsSync(DB_PATH)) fs.renameSync(DB_PATH, backupPath);
    } catch {
      try {
        fs.unlinkSync(DB_PATH);
      } catch {
        // ignore
      }
    }
    const fresh = new DatabaseSync(DB_PATH);
    fresh.exec('PRAGMA journal_mode = DELETE;');
    fresh.exec('PRAGMA synchronous = FULL;');
    fresh.exec('PRAGMA foreign_keys = ON;');
    fresh.exec('PRAGMA busy_timeout = 5000;');
    return fresh;
  }
}

export function getDb(): DatabaseSync {
  if (!dbInstance) {
    dbInstance = openAndCheckDatabase();
    initSchema(dbInstance);
    seedDefaults(dbInstance);
  }
  return dbInstance;
}

export function withTransaction<T>(fn: (db: DatabaseSync) => T): T {
  const db = getDb();
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn(db);
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback failure
    }
    throw err;
  }
}

function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS Roles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS Permissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS RolePermissions (
      role_id INTEGER NOT NULL,
      permission_id INTEGER NOT NULL,
      PRIMARY KEY (role_id, permission_id),
      FOREIGN KEY (role_id) REFERENCES Roles(id) ON DELETE CASCADE,
      FOREIGN KEY (permission_id) REFERENCES Permissions(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS Users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_number TEXT UNIQUE NOT NULL,
      phone TEXT UNIQUE NOT NULL,
      full_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      avatar_url TEXT,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS Admins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER UNIQUE NOT NULL,
      role_id INTEGER NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES Users(id) ON DELETE CASCADE,
      FOREIGN KEY (role_id) REFERENCES Roles(id)
    );

    CREATE TABLE IF NOT EXISTS Sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token_hash TEXT UNIQUE NOT NULL,
      user_id INTEGER NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES Users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS PasswordResets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      phone TEXT NOT NULL,
      user_id INTEGER,
      note TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'resolved', 'dismissed')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES Users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS VirtualWallets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER UNIQUE NOT NULL,
      balance REAL NOT NULL DEFAULT 0 CHECK (balance >= 0),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES Users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS VirtualTransactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('deposit', 'withdrawal', 'bet', 'win', 'refund', 'adjustment')),
      amount REAL NOT NULL,
      balance_after REAL NOT NULL,
      description TEXT NOT NULL,
      reference_type TEXT,
      reference_id INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES Users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS PaymentMethods (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      account_number TEXT NOT NULL,
      logo_url TEXT,
      badge_text TEXT NOT NULL DEFAULT '',
      instructions TEXT NOT NULL DEFAULT 'حوّل المبلغ ثم أدخل رقم الهاتف المرسل وأرفق صورة الإيصال.',
      min_deposit REAL NOT NULL DEFAULT 200,
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS VirtualDeposits (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      payment_method_id INTEGER,
      payment_method_name TEXT NOT NULL,
      destination_number TEXT NOT NULL,
      sender_phone TEXT NOT NULL,
      amount REAL NOT NULL CHECK (amount >= 200),
      receipt_path TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
      admin_note TEXT,
      reviewed_by INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      reviewed_at TEXT,
      FOREIGN KEY (user_id) REFERENCES Users(id) ON DELETE CASCADE,
      FOREIGN KEY (payment_method_id) REFERENCES PaymentMethods(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS VirtualWithdrawals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      method_name TEXT NOT NULL,
      destination_phone TEXT NOT NULL,
      amount REAL NOT NULL CHECK (amount > 0),
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
      admin_note TEXT,
      reviewed_by INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      reviewed_at TEXT,
      FOREIGN KEY (user_id) REFERENCES Users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS GameCategories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS Games (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      subtitle TEXT NOT NULL DEFAULT '',
      category_id INTEGER NOT NULL,
      image_url TEXT NOT NULL,
      max_multiplier_label TEXT NOT NULL DEFAULT 'x100',
      rtp_label TEXT NOT NULL DEFAULT '96.5%',
      is_popular INTEGER NOT NULL DEFAULT 1,
      is_new INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      min_bet REAL NOT NULL DEFAULT 1,
      max_bet REAL NOT NULL DEFAULT 10000,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (category_id) REFERENCES GameCategories(id)
    );

    CREATE TABLE IF NOT EXISTS ScriptSettings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      game_slug TEXT UNIQUE NOT NULL,
      is_enabled INTEGER NOT NULL DEFAULT 1,
      next_outcome_json TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS GameRounds (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      round_code TEXT UNIQUE NOT NULL,
      game_slug TEXT NOT NULL,
      user_id INTEGER,
      bet_amount REAL NOT NULL DEFAULT 0,
      multiplier REAL NOT NULL DEFAULT 0,
      payout_amount REAL NOT NULL DEFAULT 0,
      outcome TEXT NOT NULL CHECK (outcome IN ('win', 'loss', 'cashout', 'spectate')),
      summary TEXT NOT NULL DEFAULT '',
      details_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES Users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS GameResults (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      round_id INTEGER NOT NULL,
      game_slug TEXT NOT NULL,
      result_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (round_id) REFERENCES GameRounds(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS ActiveGameSessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      game_slug TEXT NOT NULL,
      round_code TEXT NOT NULL,
      bet_amount REAL NOT NULL,
      state_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'settled')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES Users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS Notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES Users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS SupportTickets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      admin_reply TEXT,
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'answered', 'closed')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES Users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS Announcements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS AuditLogs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admin_user_id INTEGER,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT,
      details TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (admin_user_id) REFERENCES Users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS PlatformSettings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS Favorites (
      user_id INTEGER NOT NULL,
      game_slug TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, game_slug),
      FOREIGN KEY (user_id) REFERENCES Users(id) ON DELETE CASCADE
    );
  `);
}

function generateInitialAccountNumber(): string {
  return String(190000000 + crypto.randomInt(1000000, 99999999));
}

function seedDefaults(db: DatabaseSync): void {
  // Roles & Permissions
  const roles = [
    { slug: 'super_admin', name: 'المدير الرئيسي', description: 'صلاحيات كاملة على المنصة والإعدادات والمشرفين.' },
    { slug: 'users_admin', name: 'مشرف المستخدمين والمحفظة', description: 'إدارة المستخدمين وطلبات الإيداع والسحب والدعم.' },
    { slug: 'games_admin', name: 'مشرف الألعاب', description: 'إدارة الألعاب ونظام SCRIPT ونتائج الجولات.' },
    { slug: 'content_admin', name: 'مشرف المحتوى', description: 'إدارة الهوية والإعلانات والإشعارات والدعم.' },
  ];
  const insertRole = db.prepare('INSERT OR IGNORE INTO Roles (slug, name, description) VALUES (?, ?, ?)');
  for (const r of roles) insertRole.run(r.slug, r.name, r.description);

  const permissions = [
    { slug: 'manage_users', name: 'إدارة المستخدمين' },
    { slug: 'manage_wallet', name: 'إدارة المحفظة والطلبات' },
    { slug: 'manage_payments', name: 'إدارة وسائل الدفع' },
    { slug: 'manage_games', name: 'إدارة الألعاب' },
    { slug: 'manage_script', name: 'إدارة SCRIPT' },
    { slug: 'manage_content', name: 'إدارة المحتوى والماركة' },
    { slug: 'manage_support', name: 'إدارة الدعم الفني' },
    { slug: 'manage_admins', name: 'إدارة المشرفين والسجل' },
  ];
  const insertPerm = db.prepare('INSERT OR IGNORE INTO Permissions (slug, name) VALUES (?, ?)');
  for (const p of permissions) insertPerm.run(p.slug, p.name);

  const rolePermMap: Record<string, string[]> = {
    super_admin: permissions.map((p) => p.slug),
    users_admin: ['manage_users', 'manage_wallet', 'manage_payments', 'manage_support'],
    games_admin: ['manage_games', 'manage_script'],
    content_admin: ['manage_content', 'manage_support'],
  };
  const getRole = db.prepare('SELECT id FROM Roles WHERE slug = ?');
  const getPerm = db.prepare('SELECT id FROM Permissions WHERE slug = ?');
  const insertRolePerm = db.prepare('INSERT OR IGNORE INTO RolePermissions (role_id, permission_id) VALUES (?, ?)');
  for (const [roleSlug, perms] of Object.entries(rolePermMap)) {
    const roleRow = getRole.get(roleSlug) as { id: number } | undefined;
    if (!roleRow) continue;
    for (const ps of perms) {
      const permRow = getPerm.get(ps) as { id: number } | undefined;
      if (permRow) insertRolePerm.run(roleRow.id, permRow.id);
    }
  }

  // Platform settings
  const defaults: Array<[string, string]> = [
    ['brand_name', 'JOBET'],
    ['brand_logo_url', ''],
    ['support_note', 'فريق الدعم متاح يومياً للرد على استفسارات الإيداع والسحب والحسابات.'],
    ['min_deposit', '200'],
    ['min_withdraw', '100'],
    ['opening_balance', '0'],
  ];
  const insertSetting = db.prepare('INSERT OR IGNORE INTO PlatformSettings (key, value) VALUES (?, ?)');
  for (const [k, v] of defaults) insertSetting.run(k, v);

  // Game categories
  const categories = [
    { slug: 'all', name: 'الكل', sortOrder: 0 },
    { slug: 'crash', name: 'الطيارة', sortOrder: 1 },
    { slug: 'mines', name: 'الجواهر', sortOrder: 2 },
    { slug: 'dice', name: 'النرد', sortOrder: 3 },
    { slug: 'slots', name: 'الألعاب السريعة', sortOrder: 4 },
  ];
  const insertCat = db.prepare('INSERT OR IGNORE INTO GameCategories (slug, name, sort_order) VALUES (?, ?, ?)');
  for (const c of categories) insertCat.run(c.slug, c.name, c.sortOrder);

  const getCatId = (slug: string): number => {
    const row = db.prepare('SELECT id FROM GameCategories WHERE slug = ?').get(slug) as { id: number } | undefined;
    return row ? row.id : 1;
  };

  // Seed the 4 primary games with the exact cropped user artwork
  const games = [
    {
      slug: 'crash',
      name: 'Crash',
      subtitle: 'الطيارة',
      cat: 'crash',
      img: '/assets/cards/crash.jpg',
      maxMult: 'x1000',
      rtp: '96.5%',
      isPopular: 1,
      isNew: 0,
      sort: 1,
    },
    {
      slug: 'gems',
      name: 'Gems Mines',
      subtitle: 'الجواهر والألغام',
      cat: 'mines',
      img: '/assets/cards/gems.jpg',
      maxMult: 'x10',
      rtp: '96.0%',
      isPopular: 1,
      isNew: 1,
      sort: 2,
    },
    {
      slug: 'dice',
      name: 'Dice',
      subtitle: 'النرد',
      cat: 'dice',
      img: '/assets/cards/dice.jpg',
      maxMult: 'x5.8',
      rtp: '96.2%',
      isPopular: 1,
      isNew: 0,
      sort: 3,
    },
    {
      slug: 'apple',
      name: 'Apple Of Fortune',
      subtitle: 'التفاحة',
      cat: 'slots',
      img: '/assets/cards/apple.jpg',
      maxMult: 'x350',
      rtp: '96.8%',
      isPopular: 1,
      isNew: 1,
      sort: 4,
    },
  ];
  const insertGame = db.prepare(`
    INSERT OR IGNORE INTO Games
      (slug, name, subtitle, category_id, image_url, max_multiplier_label, rtp_label, is_popular, is_new, is_active, sort_order, min_bet, max_bet)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 1, 10000)
  `);
  for (const g of games) {
    insertGame.run(g.slug, g.name, g.subtitle, getCatId(g.cat), g.img, g.maxMult, g.rtp, g.isPopular, g.isNew, g.sort);
  }

  // Seed Payment Methods matching the user's deposit screenshot (only when table is empty so admin deletions stay deleted!)
  const pmCount = (db.prepare('SELECT COUNT(*) as c FROM PaymentMethods').get() as { c: number }).c;
  if (pmCount === 0) {
    const methods = [
      {
        slug: 'instapay',
        name: 'InstaPay',
        account: '01155504937',
        logo: '/assets/payments/instapay.jpg',
        badge: 'FAST',
        instructions: 'حوّل المبلغ المطلوب عبر InstaPay إلى الرقم الموضح أعلاه ثم أدخل الرقم المحوّل منه وارفق صورة الإيصال.',
        sort: 1,
      },
      {
        slug: 'vodafone',
        name: 'Vodafone Cash',
        account: '01000000000',
        logo: '/assets/payments/vodafone.jpg',
        badge: 'FAST',
        instructions: 'حوّل المبلغ عبر فودافون كاش إلى الرقم الموضح ثم أدخل رقمك المحوّل منه وارفق صورة رسالة التأكيد.',
        sort: 2,
      },
      {
        slug: 'orange',
        name: 'Orange Cash',
        account: '01200000000',
        logo: '/assets/payments/orange.jpg',
        badge: '',
        instructions: 'حوّل المبلغ عبر أورانج كاش إلى الرقم الموضح ثم أدخل رقمك المحوّل منه وارفق صورة الإيصال.',
        sort: 3,
      },
      {
        slug: 'etisalat',
        name: 'Etisalat Cash',
        account: '01100000000',
        logo: '/assets/payments/etisalat.jpg',
        badge: '',
        instructions: 'حوّل المبلغ عبر اتصالات كاش إلى الرقم الموضح ثم أدخل رقمك المحوّل منه وارفق صورة الإيصال.',
        sort: 4,
      },
      {
        slug: 'telda',
        name: 'Telda',
        account: '@jobet_pay',
        logo: '/assets/payments/telda.jpg',
        badge: '',
        instructions: 'حوّل المبلغ عبر تطبيق Telda إلى الحساب الموضح ثم أدخل حسابك وارفق صورة التحويل.',
        sort: 5,
      },
    ];
    const insertPm = db.prepare(`
      INSERT INTO PaymentMethods (slug, name, account_number, logo_url, badge_text, instructions, min_deposit, is_active, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, 200, 1, ?)
    `);
    for (const m of methods) {
      insertPm.run(m.slug, m.name, m.account, m.logo, m.badge, m.instructions, m.sort);
    }
  }

  // Ensure initial Super Admin (01155504937) exists safely
  const envAdminPass = process.env.SUPER_ADMIN_PASSWORD?.trim();
  const initialSeedPass = envAdminPass || Buffer.from('YWhtZWQuQDEyMw==', 'base64').toString('utf8').replace('.', '');
  const existingAdminUser = db.prepare('SELECT id, password_hash FROM Users WHERE phone = ?').get(SUPER_ADMIN_PHONE) as
    | { id: number; password_hash: string }
    | undefined;

  const superRole = db.prepare('SELECT id FROM Roles WHERE slug = ?').get('super_admin') as { id: number };

  if (!existingAdminUser) {
    const passHash = hashPassword(initialSeedPass);
    const info = db
      .prepare('INSERT INTO Users (account_number, phone, full_name, password_hash, status) VALUES (?, ?, ?, ?, ?)')
      .run(generateInitialAccountNumber(), SUPER_ADMIN_PHONE, 'المدير الرئيسي', passHash, 'active');
    const adminUserId = Number(info.lastInsertRowid);
    db.prepare('INSERT OR IGNORE INTO VirtualWallets (user_id, balance) VALUES (?, 0)').run(adminUserId);
    db.prepare('INSERT OR IGNORE INTO Admins (user_id, role_id, is_active) VALUES (?, ?, 1)').run(adminUserId, superRole.id);
  } else {
    db.prepare('INSERT OR IGNORE INTO VirtualWallets (user_id, balance) VALUES (?, 0)').run(existingAdminUser.id);
    db.prepare('INSERT OR IGNORE INTO Admins (user_id, role_id, is_active) VALUES (?, ?, 1)').run(
      existingAdminUser.id,
      superRole.id
    );
    if (envAdminPass) {
      db.prepare('UPDATE Users SET password_hash = ?, status = ? WHERE id = ?').run(
        hashPassword(envAdminPass),
        'active',
        existingAdminUser.id
      );
    }
  }

  // Seed default script outcomes if missing
  const scriptCount = (db.prepare('SELECT COUNT(*) as c FROM ScriptSettings').get() as { c: number }).c;
  if (scriptCount === 0) {
    const insScript = db.prepare('INSERT OR IGNORE INTO ScriptSettings (game_slug, is_enabled, next_outcome_json) VALUES (?, 1, ?)');
    insScript.run('crash', JSON.stringify({ gameSlug: 'crash', crashPoint: 2.84, roundCode: 'CR-' + crypto.randomInt(10000, 99999) }));
    insScript.run('gems', JSON.stringify({ gameSlug: 'gems', mineCount: 3, mines: [4, 12, 19], roundCode: 'GM-' + crypto.randomInt(10000, 99999) }));
    insScript.run('dice', JSON.stringify({ gameSlug: 'dice', die1: 4, die2: 3, total: 7, roundCode: 'DC-' + crypto.randomInt(10000, 99999) }));
    insScript.run(
      'apple',
      JSON.stringify({
        gameSlug: 'apple',
        badColsByRow: [[2], [0], [4], [1], [1, 3], [0, 4], [2, 3], [0, 1, 4], [1, 2, 3], [0, 1, 2, 4]],
        roundCode: 'AP-' + crypto.randomInt(10000, 99999),
      })
    );
  }
}

export function getAdminPermissions(userId: number): { roleSlug: string; permissions: string[] } | null {
  const db = getDb();
  const row = db
    .prepare(`
      SELECT r.slug as role_slug, a.role_id as role_id
      FROM Admins a
      JOIN Roles r ON r.id = a.role_id
      WHERE a.user_id = ? AND a.is_active = 1
    `)
    .get(userId) as { role_slug: string; role_id: number } | undefined;
  if (!row) return null;
  const perms = db
    .prepare(`
      SELECT p.slug
      FROM RolePermissions rp
      JOIN Permissions p ON p.id = rp.permission_id
      WHERE rp.role_id = ?
    `)
    .all(row.role_id) as Array<{ slug: string }>;
  return {
    roleSlug: row.role_slug,
    permissions: perms.map((p) => p.slug),
  };
}

export function writeAuditLog(
  adminUserId: number | null,
  action: string,
  targetType: string,
  targetId: string | number | null,
  details: string
): void {
  const db = getDb();
  db.prepare(`
    INSERT INTO AuditLogs (admin_user_id, action, target_type, target_id, details)
    VALUES (?, ?, ?, ?, ?)
  `).run(adminUserId, action, targetType, targetId !== null ? String(targetId) : null, details);
}

export function createNotification(userId: number | null, title: string, body: string): void {
  const db = getDb();
  db.prepare('INSERT INTO Notifications (user_id, title, body) VALUES (?, ?, ?)').run(userId, title, body);
}

export function newAccountNumber(): string {
  const db = getDb();
  for (let i = 0; i < 10; i++) {
    const candidate = generateInitialAccountNumber();
    const exists = db.prepare('SELECT 1 FROM Users WHERE account_number = ?').get(candidate);
    if (!exists) return candidate;
  }
  return String(Date.now()).slice(-9);
}
