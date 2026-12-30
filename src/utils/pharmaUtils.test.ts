import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatINR,
  calcSchemeBreakEvenQty,
  findUnverifiedNumbers,
  validateStrategyQuality,
  shortKeyHash,
} from './format';

test('formatINR formats crore, lakh, and thousands properly', () => {
  assert.equal(formatINR(12500000), '₹1.25 Cr');
  assert.equal(formatINR(450000), '₹4.50 L');
  assert.equal(formatINR(-250000), '-₹2.50 L');
  assert.equal(formatINR(787.5), '₹787.5');
});

test('calcSchemeBreakEvenQty computes required volume and rejects zero/negative denominator', () => {
  // PTS = 100, cost = 50, f1 = 0, f2 = 0.2 -> 100 * (100 - 50) / (100 - 60) = 125
  const ok = calcSchemeBreakEvenQty(100, 100, 50, 0, 0.2);
  assert.equal(ok.error, null);
  assert.equal(ok.qty, 125);

  // PTS = 100, cost = 50, f2 = 1.0 -> denominator = 0 (rejected)
  const bad = calcSchemeBreakEvenQty(100, 100, 50, 0, 1.0);
  assert.equal(bad.qty, null);
  assert.ok(bad.error && bad.error.length > 0);
});

test('findUnverifiedNumbers accepts tool-returned values and catches invented figures', () => {
  const toolText = JSON.stringify({ sales: 450000, margin: 34.5, qty: 1200 });
  assert.deepEqual(findUnverifiedNumbers('Sales were ₹4.50 L with 34.5% margin on 1,200 units.', toolText), []);
  const bad = findUnverifiedNumbers('Sales reached ₹9.87 Cr with 8900 units.', toolText);
  assert.ok(bad.length >= 1);
});

test('validateStrategyQuality rejects generic phrasing and missing numbers/dates', () => {
  const failRes = validateStrategyQuality({
    action_plan: [{ stockist: 'A V PHARMA', sku: 'MUPSIN 5GM', offer_and_qty: 'Increase marketing', deadline: 'soon' }],
  });
  assert.equal(failRes.passed, false);
  assert.ok(failRes.failures.length >= 2);

  const passRes = validateStrategyQuality({
    action_plan: [
      {
        stockist: 'A V PHARMA',
        sku: 'MUPSIN 5GM | 5 GM TUBE',
        offer_and_qty: '50 paid + 5 free (10% slab)',
        deadline: '2026-11-15',
      },
    ],
  });
  assert.equal(passRes.passed, true);
});

test('shortKeyHash is deterministic', () => {
  assert.equal(shortKeyHash('abc123'), shortKeyHash('abc123'));
  assert.notEqual(shortKeyHash('abc123'), shortKeyHash('abc124'));
});
