import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateGemsMultiplier,
  getAppleMultiplier,
  evaluateDiceBet,
  calculateCrashMultiplierAtTime,
  estimateCrashDurationSec,
  validateBetAmount,
  validateDepositAmount,
  normalizePhone,
  isValidPhone,
  roundMoney,
} from './rules';

test('calculateGemsMultiplier increases with revealed gems and mine count', () => {
  assert.equal(calculateGemsMultiplier(3, 0), 1);
  const oneGem3Mines = calculateGemsMultiplier(3, 1);
  const twoGems3Mines = calculateGemsMultiplier(3, 2);
  const oneGem8Mines = calculateGemsMultiplier(8, 1);
  assert.ok(oneGem3Mines > 1);
  assert.ok(twoGems3Mines > oneGem3Mines);
  assert.ok(oneGem8Mines > oneGem3Mines);
});

test('getAppleMultiplier matches expected 10-row progression up to x349.68', () => {
  assert.equal(getAppleMultiplier(0), 1);
  assert.equal(getAppleMultiplier(1), 1.23);
  assert.equal(getAppleMultiplier(5), 4.02);
  assert.equal(getAppleMultiplier(10), 349.68);
});

test('evaluateDiceBet accurately evaluates under7, equal7 (x5.8), and over7', () => {
  assert.deepEqual(evaluateDiceBet(2, 3, 'under7'), { total: 5, won: true, multiplier: 2.3 });
  assert.deepEqual(evaluateDiceBet(3, 4, 'equal7'), { total: 7, won: true, multiplier: 5.8 });
  assert.deepEqual(evaluateDiceBet(5, 4, 'over7'), { total: 9, won: true, multiplier: 2.3 });
  assert.deepEqual(evaluateDiceBet(3, 4, 'under7'), { total: 7, won: false, multiplier: 0 });
  assert.deepEqual(evaluateDiceBet(2, 2, 'equal7'), { total: 4, won: false, multiplier: 0 });
});

test('crash multiplier curve is monotonic and matches duration estimate', () => {
  assert.equal(calculateCrashMultiplierAtTime(0), 1);
  const t5 = calculateCrashMultiplierAtTime(5);
  const t10 = calculateCrashMultiplierAtTime(10);
  assert.ok(t5 > 1.5);
  assert.ok(t10 > t5);
  const est = estimateCrashDurationSec(t10);
  assert.ok(Math.abs(calculateCrashMultiplierAtTime(est) - t10) < 0.08);
});

test('validateBetAmount strictly blocks zero balance and under-minimum bets', () => {
  assert.equal(validateBetAmount(20, 0).ok, false);
  assert.equal(validateBetAmount(0, 100).ok, false);
  assert.equal(validateBetAmount(-5, 100).ok, false);
  assert.equal(validateBetAmount(20, 15).ok, false);
  assert.equal(validateBetAmount(20, 20).ok, true);
  assert.equal(validateBetAmount(1, 1).ok, true);
});

test('validateDepositAmount enforces minimum 200 EGP', () => {
  assert.equal(validateDepositAmount(0).ok, false);
  assert.equal(validateDepositAmount(199).ok, false);
  assert.equal(validateDepositAmount(150, 100).ok, false);
  assert.equal(validateDepositAmount(200).ok, true);
  assert.equal(validateDepositAmount(500).ok, true);
});

test('phone normalization converts Arabic digits and validates cleanly', () => {
  assert.equal(normalizePhone('٠١١ ٥٥٥٠-٤٩٣٧'), '01155504937');
  assert.equal(isValidPhone('01155504937'), true);
  assert.equal(isValidPhone('123'), false);
  assert.equal(roundMoney(10.1 + 20.2), 30.3);
});
