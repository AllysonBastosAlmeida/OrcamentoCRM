import { computeQuoteTotals } from './quoteTotals.js';

export const QUOTE_TAX_POLICY_VERSION = 2;

export const preserveLegacyQuoteTotal = (quote) => {
  if (quote.legacyTotalAdjustment == null || quote.total == null) return quote;
  const { total } = computeQuoteTotals(quote.items || [], quote.discountValue, quote.taxRate, quote.serviceTaxRate, 0, quote.materialMarginRate);
  return { ...quote, legacyTotalAdjustment: Number(quote.total) - total };
};

export const migrateQuoteTaxes = (quote, backup) => {
  if (quote.taxPolicyVersion >= QUOTE_TAX_POLICY_VERSION) return quote;
  // Versao 1 tambem foi usada por novos orcamentos, que nao precisam de migracao.
  if (quote.taxPolicyVersion === 1 && !(quote.taxRate === 6 && quote.serviceTaxRate === 0)) return quote;
  const rawDate = String(quote.createdAt || '').trim();
  let day = rawDate.slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}T/.test(rawDate)) {
    const timestamp = Date.parse(rawDate);
    if (Number.isFinite(timestamp)) day = new Date(timestamp - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day > '2026-11-13') return quote;
  const canRestore = quote.taxPolicyVersion === 1 && backup
    && quote.updatedAt === backup.updatedAt
    && JSON.stringify(quote.items) === JSON.stringify(backup.items)
    && Number(quote.discountValue || 0) === Number(backup.discountValue || 0);
  const original = canRestore ? backup : quote;
  const updated = { ...quote, taxRate: 6, serviceTaxRate: 0, taxPolicyVersion: QUOTE_TAX_POLICY_VERSION,
    subtotal: original.subtotal, total: original.total, totalNumber: original.totalNumber ?? original.total };
  if (quote.items?.length && original.total != null && Number.isFinite(Number(original.total))) {
    const { total } = computeQuoteTotals(quote.items, quote.discountValue, 6, 0);
    // Preserva o preco comercial salvo, inclusive diferencas existentes na composicao.
    updated.legacyTotalAdjustment = Number(original.total) - total;
  } else if (!quote.items?.length && original.total != null) {
    updated.legacyTotalAdjustment = Number(original.total) + Number(quote.discountValue || 0);
  }
  return updated;
};
