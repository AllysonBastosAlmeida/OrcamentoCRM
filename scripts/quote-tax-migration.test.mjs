import test from 'node:test';
import assert from 'node:assert/strict';
import { migrateQuoteTaxes, preserveLegacyQuoteTotal } from '../src/utils/quoteTaxMigration.js';
import { computeQuoteTotals } from '../src/utils/quoteTotals.js';

test('migrates fields through the cutoff without changing the saved commercial price', () => {
  const quote = { createdAt: '2026-11-14T02:59:59Z', taxRate: 6, serviceTaxRate: 6, subtotal: 300, total: 318,
    items: [{ type: 'materiais', price: 100, quantity: 1 }, { type: 'servicos', price: 200, quantity: 1 }] };
  const updated = migrateQuoteTaxes(quote);
  assert.equal(updated.taxRate, 6);
  assert.equal(updated.serviceTaxRate, 0);
  assert.equal(updated.total, 318);
  assert.equal(updated.subtotal, 300);
  assert.equal(computeQuoteTotals(updated.items, 0, 6, 0, updated.legacyTotalAdjustment).total, 318);
  assert.equal(quote.serviceTaxRate, 6);
  assert.equal(migrateQuoteTaxes(updated), updated);
});

test('restores the pre-migration backup without replacing subsequent edits', () => {
  const backup = { id: 'q', createdAt: '2026-11-01', updatedAt: '2026-11-02', subtotal: 100, total: 106,
    items: [{ type: 'servicos', price: 100, quantity: 1 }] };
  const broken = { ...backup, taxPolicyVersion: 1, taxRate: 6, serviceTaxRate: 0, total: 100 };
  const restored = migrateQuoteTaxes(broken, backup);
  assert.equal(restored.total, 106);
  assert.equal(computeQuoteTotals(restored.items, 0, 6, 0, restored.legacyTotalAdjustment).total, 106);
  assert.equal(migrateQuoteTaxes({ ...broken, updatedAt: '2026-11-03', total: 123 }, backup).total, 123);
});

test('keeps the exact saved price even when the original item composition differs', () => {
  const quote = { createdAt: '2026-11-01', total: 3418.5, items: [{ type: 'servicos', price: 3317.4, quantity: 1 }] };
  const result = migrateQuoteTaxes(quote);
  assert.equal(result.total, 3418.5);
  assert.equal(computeQuoteTotals(result.items, 0, 6, 0, result.legacyTotalAdjustment).total, 3418.5);
});

test('leaves later quotes and new quotes created after rollout unchanged', () => {
  for (const quote of [
    { createdAt: '2026-11-14T03:00:00Z', taxRate: 8, serviceTaxRate: 11 },
    { createdAt: '2026-11-13', taxPolicyVersion: 1, taxRate: 8, serviceTaxRate: 11 },
    { createdAt: '', total: 100 },
  ]) assert.equal(migrateQuoteTaxes(quote), quote);
});

test('preserves saved totals for historical quotes without item composition', () => {
  const updated = migrateQuoteTaxes({ createdAt: '2026-11-01', total: 100, items: [] });
  assert.equal(updated.total, 100);
  assert.equal(updated.serviceTaxRate, 0);
});

test('preserves an incomplete historical quote with a discount when opening its editor', () => {
  const quote = { createdAt: '2026-11-01', total: 123, discountValue: 10, items: [] };
  const result = preserveLegacyQuoteTotal(migrateQuoteTaxes(quote));
  assert.equal(computeQuoteTotals(result.items, result.discountValue, result.taxRate, result.serviceTaxRate, result.legacyTotalAdjustment).total, 123);
});
