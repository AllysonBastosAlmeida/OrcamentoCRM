import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const bundled = await build({
  entryPoints: ['src/services/quoteLoader.js'], bundle: true, write: false, platform: 'node', format: 'esm',
  plugins: [{ name: 'quote-sources', setup(plugin) {
    plugin.onResolve({ filter: /\/(?:quotes|quoteSheet)\.js$|^\.\/(?:quotes|quoteSheet)\.js$/ }, args => ({ path: args.path, namespace: 'fixture' }));
    plugin.onLoad({ filter: /.*/, namespace: 'fixture' }, ({ path }) => ({ contents:
      path.endsWith('quoteSheet.js')
        ? `export const hasQuoteSheetConfig = globalThis.__quoteLoaderFixture.enabled;
           export const fetchQuoteHistory = async () => {
             const fixture = globalThis.__quoteLoaderFixture;
             fixture.calls += 1;
             if (fixture.failure) throw new Error('Offline');
             return fixture.remote;
           };`
        : 'export const getQuotes = () => globalThis.__quoteLoaderFixture.local;',
    }));
  } }],
});
let loadId = 0;
const loadSnapshot = async (t, fixture) => {
  const previous = globalThis.__quoteLoaderFixture;
  const data = { enabled: true, local: [], remote: [], calls: 0, ...fixture };
  globalThis.__quoteLoaderFixture = data;
  t.after(() => { globalThis.__quoteLoaderFixture = previous; });
  const module = await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}#${++loadId}`);
  return { snapshot: await module.loadQuoteSnapshot(), data };
};
const items = [{ id: 'material', type: 'materiais', price: 100, quantity: 1 }];

test('async quote loading merges sources without losing remote quotes or editable tax rates', async t => {
  const local = { id: 'local-1', poNumber: '215', createdAt: '2026-12-27', clientName: 'Contato manual', taxRate: 8, items };
  const remote = [{ poNumber: '215', details: { id: 'remote-1', createdAt: '2026-12-27', total: 140.4, taxRate: 8,
    serviceTaxRate: 11, materialMarginRate: 30, materialPriceIsCost: true, items } },
  { poNumber: '214', details: { id: 'remote-2', total: 99, createdAt: '2026-12-26' } }];
  const { snapshot, data } = await loadSnapshot(t, { local: [local], remote });
  assert.equal(data.calls, 1);
  assert.equal(snapshot.syncInfo.status, 'success');
  assert.equal(snapshot.quotes.length, 2);
  const merged = snapshot.quotes.find(quote => quote.poNumber === '215');
  assert.equal(merged.clientName, 'Contato manual');
  assert.equal(merged.serviceTaxRate, 11);
  assert.equal(merged.materialMarginRate, 30);
  assert.equal(merged.total, 140.4);
});

test('a failed remote request keeps local data and historical totals', async t => {
  t.mock.method(console, 'warn', () => {});
  const local = { id: 'old', poNumber: '100', createdAt: '2026-10-01', taxRate: 6, total: 106, items };
  const before = JSON.stringify(local);
  const { snapshot } = await loadSnapshot(t, { local: [local], failure: true });
  assert.equal(snapshot.syncInfo.status, 'error');
  assert.equal(snapshot.quotes.length, 1);
  assert.equal(snapshot.quotes[0].total, 106);
  assert.equal(snapshot.quotes[0].serviceTaxRate, 0);
  assert.equal(JSON.stringify(local), before);
});

test('local mode avoids network access and respects explicit zero tax and margin', async t => {
  const local = { id: 'local', createdAt: '2026-12-27', taxRate: 0, serviceTaxRate: 0, materialMarginRate: 0, items, total: 100 };
  const { snapshot, data } = await loadSnapshot(t, { enabled: false, local: [local] });
  assert.equal(data.calls, 0);
  assert.equal(snapshot.syncInfo.status, 'local');
  assert.equal(snapshot.quotes[0].taxRate, 0);
  assert.equal(snapshot.quotes[0].materialMarginRate, 0);
  assert.equal(snapshot.quotes[0].total, 100);
});
