import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import XLSX from 'xlsx';
import { buildQuoteDetailsWorkbook } from '../src/utils/quoteWorkbook.js';
import { exportQuoteDetailsToExcel } from '../src/utils/exporters.js';

const material = { id: 'm1', sku: 'MAT-1', name: 'Material de teste', type: 'materiais', category: 'Rede', unit: 'Un', price: 100, quantity: 1 };
const service = { id: 's1', name: 'Instalação', type: 'servicos', unit: 'Un', price: 100, quantity: 1 };
const base = { title: 'Projeto atual', clientCompany: 'Cliente teste', clientName: 'Responsável manual',
  clientEmail: 'contato@example.com', status: 'Enviado', validUntil: '2027-01-27', deliveryTime: '5', paymentTerms: '30',
  taxRate: 8, serviceTaxRate: 11, materialMarginRate: 30, materialPriceIsCost: true,
  showItemValues: false, scope: 'Escopo atual', notes: 'Premissas atuais', items: [material, service] };
const info = sheet => Object.fromEntries(XLSX.utils.sheet_to_json(sheet, { header: 1 }).slice(1));
const readWorkbook = async quote => {
  const workbook = buildQuoteDetailsWorkbook(quote);
  const bytes = await workbook.xlsx.writeBuffer();
  const reopened = new ExcelJS.Workbook();
  await reopened.xlsx.load(bytes);
  return { workbook: reopened, sheets: XLSX.read(bytes, { type: 'buffer', cellNF: true }) };
};

test('exports two tabs and every inserted item, including technical daily items', async () => {
  const daily = { id: 'diaria-tecnico', name: 'Diária técnico', type: 'servicos', price: 215, quantity: 2, unit: 'D', realCost: 125 };
  const quote = { ...base, items: [...base.items, daily] };
  const before = JSON.stringify(quote);
  const { workbook, sheets } = await readWorkbook(quote);
  assert.deepEqual(sheets.SheetNames, ['Itens do orçamento', 'Dados do orçamento']);
  const itemSheet = sheets.Sheets['Itens do orçamento'];
  assert.equal(itemSheet.B2.v, material.name);
  assert.equal(itemSheet.B3.v, service.name);
  assert.equal(itemSheet.B4.v, daily.name);
  assert.equal(itemSheet.G4.v, 2);
  assert.equal(itemSheet.H2.v, 100);
  assert.equal(itemSheet.K2.v, 0.08);
  assert.equal(itemSheet.K2.z, '0.00%');
  assert.equal(itemSheet.L2.v, 8);
  assert.equal(itemSheet.M2.v, 108);
  assert.equal(itemSheet.N2.v, 0.3);
  assert.equal(itemSheet.O2.v, 32.4);
  assert.equal(itemSheet.Q2.v, 140.4);
  assert.equal(itemSheet.K3.v, 0.11);
  assert.equal(itemSheet.N3.v, 0);
  assert.equal(itemSheet.Q3.v, 111);
  assert.equal(itemSheet.R2.v, 100);
  assert.equal(itemSheet.R4.v, 125);
  assert.equal(itemSheet.S4.v, 250);
  assert.equal(itemSheet.Q5.v.toFixed(2), '728.70');
  const rows = info(sheets.Sheets['Dados do orçamento']);
  assert.equal(rows['Cliente / empresa'], base.clientCompany);
  assert.equal(rows['Responsável do cliente'], base.clientName);
  assert.equal(rows.Escopo, base.scope);
  assert.equal(rows.Premissas, base.notes);
  assert.equal(rows['Total do orçamento'].toFixed(2), '728.70');
  assert.equal(workbook.getWorksheet('Itens do orçamento').getTable('ItensOrcamento').table.tableRef, 'A1:S5');
  assert.equal(JSON.stringify(quote), before);
});

test('allocates discounts, calculates sequential tax/margin and references editable information cells', async () => {
  const { sheets } = await readWorkbook({ ...base, discountValue: 20 });
  const sheet = sheets.Sheets['Itens do orçamento'];
  assert.equal(sheet.J2.v, 10);
  assert.equal(sheet.J3.v, 10);
  assert.equal(sheet.L2.v, 7.2);
  assert.equal(sheet.M2.v, 97.2);
  assert.equal(sheet.O2.v, 29.16);
  assert.equal(sheet.Q2.v.toFixed(2), '126.36');
  assert.equal(sheet.Q3.v, 99.9);
  assert.equal(sheet.Q4.v.toFixed(2), '226.26');
  assert.match(sheet.K2.f, /^'Dados do orçamento'!\$B\$\d+$/);
  assert.equal(sheet.O2.f, 'M2*N2');
  assert.equal(sheet.Q2.f, 'M2+O2');
  assert.equal(sheet.Q4.f, 'SUBTOTAL(109,Q2:Q3)');
});

test('preserves a historical saved total and identifies its adjustment separately from real items', async () => {
  const quote = { ...base, materialPriceIsCost: false, taxRate: 6, serviceTaxRate: 0, materialMarginRate: 0,
    total: 212, items: [material, service] };
  const { sheets } = await readWorkbook(quote);
  const rows = info(sheets.Sheets['Dados do orçamento']);
  assert.equal(rows['Total do orçamento'], 212);
  assert.equal(rows['Total da composição dos itens'], 206);
  assert.equal(rows['Ajuste de preservação do valor original'], 6);
  assert.equal(sheets.Sheets['Itens do orçamento'].Q4.v, 206);
  assert.equal(sheets.Sheets['Itens do orçamento'].B4?.v, undefined);
  assert.equal(sheets.Sheets['Itens do orçamento'].A4.v, 'Totais');
});

test('supports explicit zeros and leaves unknown internal costs empty', async () => {
  const { sheets } = await readWorkbook({ ...base, taxRate: 0, serviceTaxRate: 0, materialMarginRate: 0,
    items: [material, { ...service, realCost: 0 }] });
  const itemSheet = sheets.Sheets['Itens do orçamento'];
  assert.equal(itemSheet.K2.v, 0);
  assert.equal(itemSheet.N2.v, 0);
  assert.equal(itemSheet.Q2.v, 100);
  assert.equal(itemSheet.R3.v, 0);
  const unknown = await readWorkbook({ ...base, items: [service] });
  assert.equal(unknown.sheets.Sheets['Itens do orçamento'].R2?.v, undefined);
  const empty = await readWorkbook({ ...base, total: 123, items: [] });
  assert.equal(info(empty.sheets.Sheets['Dados do orçamento'])['Total do orçamento'], 123);
});

test('downloads the current snapshot as xlsx, using supplied totals instead of a previous saved total', async t => {
  let blob;
  let filename;
  t.mock.method(URL, 'createObjectURL', value => { blob = value; return 'blob:test-export'; });
  t.mock.method(URL, 'revokeObjectURL', () => {});
  const previousDocument = globalThis.document;
  globalThis.document = { createElement: () => ({ click() { filename = this.download; } }) };
  t.after(() => { globalThis.document = previousDocument; });
  await exportQuoteDetailsToExcel({ ...base, title: 'Alteração não salva', materialMarginRate: 20, total: 240.6 });
  assert.equal(blob.type, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  assert.equal(filename, 'Cliente teste - Alteração não salva.xlsx');
  const sheets = XLSX.read(await blob.arrayBuffer(), { type: 'array' });
  assert.equal(info(sheets.Sheets['Dados do orçamento'])['Total do orçamento'], 240.6);
  assert.equal(sheets.Sheets['Itens do orçamento'].N2.v, 0.2);
  assert.equal(sheets.Sheets['Itens do orçamento'].Q2.v, 129.6);
});
