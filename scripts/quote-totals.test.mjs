import test from 'node:test';
import assert from 'node:assert/strict';
import { computeQuoteTotals } from '../src/utils/quoteTotals.js';

const material = { type: 'materiais', price: 100, quantity: 2 };
const service = { type: 'servicos', price: 100, quantity: 1 };

test('applies material and service taxes separately, including single-type quotes', () => {
  assert.equal(computeQuoteTotals([material], 0, 8, 11).total, 216);
  assert.equal(computeQuoteTotals([service], 0, 8, 11).total, 111);
  assert.deepEqual(computeQuoteTotals([material, service], 0, 8, 11), { subtotal: 300, taxValue: 27, marginValue: 0, total: 327 });
});

test('allocates the discount proportionally before calculating taxes', () => {
  assert.deepEqual(computeQuoteTotals([material, service], 30, 8, 11), { subtotal: 300, taxValue: 24.3, marginValue: 0, total: 294.3 });
});

test('preserves legacy rates and supports explicit zero service tax', () => {
  assert.equal(computeQuoteTotals([material, service], 0, 6).total, 318);
  assert.equal(computeQuoteTotals([material, service], 0, 8, 0).total, 316);
  assert.deepEqual(computeQuoteTotals([], 0, 8, 11), { subtotal: 0, taxValue: 0, marginValue: 0, total: 0 });
});

test('uses the material base cost, then 8% tax, then a 30% increase', () => {
  const item = { ...material, quantity: 1 };
  const totals = computeQuoteTotals([item], 0, 8, 11, 0, 30);
  assert.equal(totals.subtotal, 100);
  assert.equal(totals.taxValue, 8);
  assert.equal(totals.marginValue, 32.4);
  assert.equal(totals.total, 140.4);
  assert.equal(item.price, 100);
  assert.equal(computeQuoteTotals([item], 0, 8, 11, 0, 30).total, 140.4);
});

test('recalculates editable rates from the base without accumulating previous increases', () => {
  const items = [{ ...material, quantity: 1 }];
  assert.equal(computeQuoteTotals(items, 0, 10, 11, 0, 20).total, 132);
  assert.equal(computeQuoteTotals(items, 0, 0, 11, 0, 30).total, 130);
  assert.equal(computeQuoteTotals(items, 0, 8, 11, 0, 0).total, 108);
  assert.equal(computeQuoteTotals(items, 0, 0, 11, 0, 0).total, 100);
});

test('applies the margin only to materials and respects quantity and discount allocation', () => {
  const totals = computeQuoteTotals([material, service], 30, 8, 11, 0, 30);
  assert.equal(totals.total.toFixed(2), '352.62');
  assert.equal(totals.marginValue.toFixed(2), '58.32');
  assert.equal(computeQuoteTotals([service], 0, 8, 11, 0, 30).total, 111);
  assert.equal(computeQuoteTotals([], 0, 8, 11, 0, 30).total, 0);
});
