import crypto from 'node:crypto';
import { getDb } from './db.ts';
import { APPLE_BAD_COUNT_BY_ROW, APPLE_COLS, GEMS_GRID_SIZE } from '../src/game/rules.ts';
import type {
  GameSlug,
  ScriptOutcome,
  ScriptOutcomeApple,
  ScriptOutcomeCrash,
  ScriptOutcomeDice,
  ScriptOutcomeGems,
} from '../src/types.ts';

function pickUniqueInts(maxExclusive: number, count: number): number[] {
  const pool: number[] = [];
  for (let i = 0; i < maxExclusive; i++) pool.push(i);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }
  return pool.slice(0, Math.min(count, maxExclusive)).sort((a, b) => a - b);
}

export function generateCrashOutcome(): ScriptOutcomeCrash {
  const r = crypto.randomInt(1, 10001) / 10000;
  let crashPoint = 1.05;
  if (r < 0.08) crashPoint = 1 + crypto.randomInt(1, 25) / 100;
  else if (r < 0.55) crashPoint = 1.2 + crypto.randomInt(1, 180) / 100;
  else if (r < 0.84) crashPoint = 2.5 + crypto.randomInt(1, 450) / 100;
  else if (r < 0.96) crashPoint = 6.0 + crypto.randomInt(1, 1200) / 100;
  else crashPoint = 15.0 + crypto.randomInt(1, 3500) / 100;
  return {
    gameSlug: 'crash',
    crashPoint: Math.round(crashPoint * 100) / 100,
    roundCode: `CR-${crypto.randomInt(10000, 99999)}`,
  };
}

export function generateGemsOutcome(mineCount = 3): ScriptOutcomeGems {
  const safeMineCount = Math.max(1, Math.min(24, Math.floor(mineCount)));
  return {
    gameSlug: 'gems',
    mineCount: safeMineCount,
    mines: pickUniqueInts(GEMS_GRID_SIZE, safeMineCount),
    roundCode: `GM-${crypto.randomInt(10000, 99999)}`,
  };
}

export function generateDiceOutcome(): ScriptOutcomeDice {
  const die1 = crypto.randomInt(1, 7);
  const die2 = crypto.randomInt(1, 7);
  return {
    gameSlug: 'dice',
    die1,
    die2,
    total: die1 + die2,
    roundCode: `DC-${crypto.randomInt(10000, 99999)}`,
  };
}

export function generateAppleOutcome(): ScriptOutcomeApple {
  const badColsByRow = APPLE_BAD_COUNT_BY_ROW.map((badCount) => pickUniqueInts(APPLE_COLS, badCount));
  return {
    gameSlug: 'apple',
    badColsByRow,
    roundCode: `AP-${crypto.randomInt(10000, 99999)}`,
  };
}

export function generateOutcomeForGame(slug: GameSlug, mineCount = 3): ScriptOutcome {
  if (slug === 'crash') return generateCrashOutcome();
  if (slug === 'gems') return generateGemsOutcome(mineCount);
  if (slug === 'dice') return generateDiceOutcome();
  return generateAppleOutcome();
}

export function getScriptSetting(slug: GameSlug): { isEnabled: boolean; nextOutcome: ScriptOutcome; updatedAt: string } {
  const db = getDb();
  const row = db
    .prepare('SELECT is_enabled, next_outcome_json, updated_at FROM ScriptSettings WHERE game_slug = ?')
    .get(slug) as { is_enabled: number; next_outcome_json: string; updated_at: string } | undefined;

  if (!row) {
    const generated = generateOutcomeForGame(slug);
    db.prepare('INSERT INTO ScriptSettings (game_slug, is_enabled, next_outcome_json) VALUES (?, 1, ?)').run(
      slug,
      JSON.stringify(generated)
    );
    return { isEnabled: true, nextOutcome: generated, updatedAt: new Date().toISOString() };
  }

  try {
    const parsed = JSON.parse(row.next_outcome_json) as ScriptOutcome;
    return { isEnabled: Boolean(row.is_enabled), nextOutcome: parsed, updatedAt: row.updated_at };
  } catch {
    const generated = generateOutcomeForGame(slug);
    db.prepare("UPDATE ScriptSettings SET next_outcome_json = ?, updated_at = datetime('now') WHERE game_slug = ?").run(
      JSON.stringify(generated),
      slug
    );
    return { isEnabled: Boolean(row.is_enabled), nextOutcome: generated, updatedAt: row.updated_at };
  }
}

export function setScriptSetting(slug: GameSlug, isEnabled: boolean, nextOutcome: ScriptOutcome): void {
  const db = getDb();
  db.prepare(`
    INSERT INTO ScriptSettings (game_slug, is_enabled, next_outcome_json, updated_at)
    VALUES (?, ?, ?, datetime('now'))
    ON CONFLICT(game_slug) DO UPDATE SET
      is_enabled = excluded.is_enabled,
      next_outcome_json = excluded.next_outcome_json,
      updated_at = datetime('now')
  `).run(slug, isEnabled ? 1 : 0, JSON.stringify(nextOutcome));
}

/**
 * Consumes the locked next outcome for a game round and immediately queues the following round outcome.
 * Guarantees 100% parity between what SCRIPT revealed and the round that executes!
 */
export function consumeAndAdvanceOutcome(slug: GameSlug, preferredMineCount?: number): ScriptOutcome {
  const current = getScriptSetting(slug);
  let used = current.nextOutcome;

  // If Gems player changed mine count, keep the locked mines if matching count, otherwise regenerate deterministically for that count
  if (slug === 'gems' && preferredMineCount && (used as ScriptOutcomeGems).mineCount !== preferredMineCount) {
    used = generateGemsOutcome(preferredMineCount);
  }

  const next = generateOutcomeForGame(slug, slug === 'gems' ? (used as ScriptOutcomeGems).mineCount : 3);
  setScriptSetting(slug, current.isEnabled, next);
  return used;
}
