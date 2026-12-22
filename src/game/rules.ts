/**
 * Pure deterministic game math & validation rules.
 * Decoupled from DOM/React/DB so both server and client share identical odds and unit tests.
 */

export const MIN_BET_EGP = 1;
export const MIN_DEPOSIT_EGP = 200;
export const MIN_WITHDRAW_EGP = 100;

export const GEMS_GRID_SIZE = 25;

/**
 * Computes Gems Mines multiplier after revealing `revealedSafe` gems out of 25 cells with `mineCount` mines.
 */
export function calculateGemsMultiplier(mineCount: number, revealedSafe: number): number {
  const safeTotal = GEMS_GRID_SIZE - mineCount;
  if (mineCount < 1 || mineCount >= GEMS_GRID_SIZE) return 1;
  if (revealedSafe <= 0) return 1;
  if (revealedSafe > safeTotal) return 1;

  let prob = 1;
  for (let i = 0; i < revealedSafe; i++) {
    prob *= (safeTotal - i) / (GEMS_GRID_SIZE - i);
  }
  const houseEdge = 0.96;
  const raw = houseEdge / prob;
  return Math.max(1.01, Math.round(raw * 100) / 100);
}

/**
 * Apple Of Fortune ladder (10 rows, 5 columns each).
 * Bad apple count per row increases with height.
 */
export const APPLE_ROWS = 10;
export const APPLE_COLS = 5;

export const APPLE_BAD_COUNT_BY_ROW: readonly number[] = [
  1, // row 1 (bottom) - 4/5 safe
  1, // row 2
  1, // row 3
  1, // row 4
  2, // row 5 - 3/5 safe
  2, // row 6
  2, // row 7
  3, // row 8 - 2/5 safe
  3, // row 9
  4, // row 10 (top) - 1/5 safe
];

export const APPLE_MULTIPLIERS: readonly number[] = [
  1.23,
  1.54,
  1.93,
  2.41,
  4.02,
  6.71,
  11.18,
  27.97,
  69.93,
  349.68,
];

export function getAppleMultiplier(clearedRows: number): number {
  if (clearedRows <= 0) return 1;
  const idx = Math.min(clearedRows - 1, APPLE_MULTIPLIERS.length - 1);
  return APPLE_MULTIPLIERS[idx];
}

/**
 * Dice (2 dice, sum 2..12) markets matching the Dice card (up to x5.8 for Exact 7!).
 */
export type DiceBetChoice = 'under7' | 'equal7' | 'over7';

export const DICE_MULTIPLIERS: Record<DiceBetChoice, number> = {
  under7: 2.3,
  equal7: 5.8,
  over7: 2.3,
};

export function evaluateDiceBet(
  die1: number,
  die2: number,
  choice: DiceBetChoice
): { total: number; won: boolean; multiplier: number } {
  const total = die1 + die2;
  let won = false;
  if (choice === 'under7') won = total < 7;
  else if (choice === 'equal7') won = total === 7;
  else if (choice === 'over7') won = total > 7;
  return {
    total,
    won,
    multiplier: won ? DICE_MULTIPLIERS[choice] : 0,
  };
}

/**
 * Crash flight multiplier growth curve as a function of elapsed flight seconds.
 */
export function calculateCrashMultiplierAtTime(elapsedSec: number): number {
  if (elapsedSec <= 0) return 1.0;
  const value = Math.exp(0.115 * elapsedSec + 0.004 * elapsedSec * elapsedSec);
  return Math.max(1.0, Math.round(value * 100) / 100);
}

/**
 * Inverse estimate: time in seconds for flight to reach a given multiplier.
 */
export function estimateCrashDurationSec(targetMultiplier: number): number {
  const target = Math.max(1.0, targetMultiplier);
  let lo = 0;
  let hi = 90;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (calculateCrashMultiplierAtTime(mid) < target) lo = mid;
    else hi = mid;
  }
  return Math.round(hi * 100) / 100;
}

/**
 * Strict wager validator shared between client hints and server authorization.
 */
export function validateBetAmount(
  amount: number,
  balance: number,
  minBet = MIN_BET_EGP,
  maxBet = 10000
): { ok: boolean; error?: string } {
  if (!Number.isFinite(amount)) {
    return { ok: false, error: 'أدخل مبلغ رهان صحيح.' };
  }
  if (amount < minBet) {
    return { ok: false, error: `الحد الأدنى للرهان هو ${minBet} ج.م.` };
  }
  if (amount > maxBet) {
    return { ok: false, error: `الحد الأقصى للرهان هو ${maxBet} ج.م.` };
  }
  if (balance < amount) {
    return { ok: false, error: 'رصيدك غير كافٍ. قم بالإيداع للمتابعة.' };
  }
  return { ok: true };
}

/**
 * Strict deposit validator enforcing the user's minimum 200 EGP rule.
 */
export function validateDepositAmount(
  amount: number,
  minDeposit = MIN_DEPOSIT_EGP
): { ok: boolean; error?: string } {
  const effectiveMin = Math.max(MIN_DEPOSIT_EGP, minDeposit);
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, error: 'أدخل مبلغ إيداع صحيح.' };
  }
  if (amount < effectiveMin) {
    return { ok: false, error: `الحد الأدنى للإيداع هو ${effectiveMin} ج.م.` };
  }
  if (amount > 100000) {
    return { ok: false, error: 'المبلغ يتجاوز الحد المسموح للطلب الواحد.' };
  }
  return { ok: true };
}

/**
 * Round to 2 decimal places safely for money math.
 */
export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Phone normalizer (strips spaces/dashes, accepts Egyptian & international digits).
 */
export function normalizePhone(raw: string): string {
  return String(raw || '')
    .replace(/[\s\-()]/g, '')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
}

export function isValidPhone(raw: string): boolean {
  const cleaned = normalizePhone(raw);
  return /^\d{8,15}$/.test(cleaned);
}
