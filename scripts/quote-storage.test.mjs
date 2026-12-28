import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

// Isola apenas Graph e auditoria; executa o servico real de orcamentos e seu armazenamento.
const bundled = await build({
  entryPoints: ['src/services/quotes.js'], bundle: true, write: false, platform: 'node', format: 'esm',
  plugins: [{ name: 'offline-services', setup(plugin) {
    plugin.onResolve({ filter: /(?:quoteSheet|userSession|audit)\.js$/ }, args => ({ path: args.path, namespace: 'offline' }));
    plugin.onLoad({ filter: /.*/, namespace: 'offline' }, ({ path }) => ({ contents:
      path.endsWith('quoteSheet.js')
        ? 'export const hasQuoteSheetConfig = false; export const appendQuoteRow = async () => {}; export const deleteQuoteRow = async () => {}; export const updateQuoteApprovalStatus = async () => {}; export const updateQuoteConditionStatus = async () => {}; export const updateQuoteRow = async () => {};'
        : path.endsWith('userSession.js') ? 'export const getCurrentUser = () => null;'
          : 'export const appendAuditEntry = () => {};',
    }));
  } }],
});
let loadId = 0;
const loadService = async (t, entries = {}) => {
  const previousStorage = globalThis.localStorage;
  const values = new Map(Object.entries(entries));
  globalThis.localStorage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)) };
  t.after(() => { globalThis.localStorage = previousStorage; });
  const code = bundled.outputFiles[0].text;
  const service = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}#${++loadId}`);
  return { service, values };
};
const key = 'crm-orcamentos:quotes';
const legacy = { id: 'old', createdAt: '2026-10-24', updatedAt: '2026-10-25', taxRate: 6,
  serviceTaxRate: 6, total: 318, subtotal: 300,
  items: [{ id: 'm1', type: 'materiais', price: 100, quantity: 2 }, { id: 's1', type: 'servicos', price: 100, quantity: 1 }] };

test('an invalid optional backup cannot hide valid current quotes', async t => {
  t.mock.method(console, 'warn', () => {});
  const { service } = await loadService(t, { [key]: JSON.stringify([legacy]), [`${key}:before-tax-migration-2026-11-13`]: '{invalid' });
  assert.equal(service.getQuotes().length, 1);
  assert.equal(service.getQuotes()[0].total, 318);
});

test('creating and editing quotes persists defaults and allows explicit zero margin', async t => {
  const { service, values } = await loadService(t);
  const created = await service.createQuote({ items: [{ type: 'materiais', price: 100, quantity: 1 }] });
  assert.equal(created.taxRate, 8);
  assert.equal(created.serviceTaxRate, 11);
  assert.equal(created.materialMarginRate, 30);
  assert.equal(created.total, 140.4);
  const updated = await service.updateQuote(created.id, { materialMarginRate: 0 });
  assert.equal(updated.total, 108);
  assert.equal(JSON.parse(values.get(key))[0].materialMarginRate, 0);
});

test('editing general data and approval cannot change a historical saved total', async t => {
  const { service } = await loadService(t, { [key]: JSON.stringify([legacy]) });
  const updated = await service.updateQuote('old', { title: 'Projeto revisado' });
  assert.equal(updated.total, 318);
  assert.equal(updated.taxRate, 6);
  assert.equal(updated.serviceTaxRate, 0);
  const approved = await service.updateQuoteApproval(updated, 'Aprovado');
  assert.equal(approved.total, 318);
});
