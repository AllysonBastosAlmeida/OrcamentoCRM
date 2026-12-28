import ExcelJS from 'exceljs';
import { computeQuoteTotals } from './quoteTotals.js';
import { formatDate } from './formatters.js';

const currencyFormat = '"R$" #,##0.00;[Red]-"R$" #,##0.00';
const percentFormat = '0.00%';
const number = (value) => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  const text = String(value ?? '').replace(/[^\d,.-]/g, '');
  return Number(text.includes(',') ? text.replace(/\./g, '').replace(',', '.') : text) || 0;
};

const columns = [
  ['Item', 6], ['Descrição', 42], ['Tipo', 10], ['Categoria', 22], ['SKU', 18], ['Unidade', 8],
  ['Qtd.', 8], ['Base unit. (R$)', 15], ['Base total (R$)', 15],
  ['Desconto (R$)', 14], ['Imposto (%)', 12], ['Imposto (R$)', 14],
  ['Com imposto (R$)', 17], ['Margem (%)', 12], ['Margem (R$)', 14],
  ['Final unit. (R$)', 15], ['Total final (R$)', 16],
  ['Custo unit. (R$)', 16], ['Custo total (R$)', 16],
];

const wrappedLineCount = (value, width) => String(value ?? '').split(/\r?\n/).reduce((total, paragraph) => {
  let lines = 1;
  let length = 0;
  for (const word of paragraph.split(/\s+/).filter(Boolean)) {
    if (length && length + 1 + word.length > width) {
      lines += 1;
      length = 0;
    }
    const size = word.length + (length ? 1 : 0);
    lines += Math.floor((length + size - 1) / width);
    length = ((length + size - 1) % width) + 1;
  }
  return total + lines;
}, 0);

export const buildQuoteDetailsWorkbook = (quote = {}) => {
  const items = Array.isArray(quote.items) ? quote.items : [];
  const taxRate = number(quote.taxRate);
  const serviceTaxRate = number(quote.serviceTaxRate ?? quote.taxRate);
  const materialMarginRate = number(quote.materialMarginRate);
  const discount = number(quote.discountValue);
  const baseSubtotal = items.reduce((sum, item) => sum + number(item.price) * number(item.quantity), 0);
  const totals = computeQuoteTotals(items, discount, taxRate, serviceTaxRate, 0, materialMarginRate);
  const subtotal = items.length ? baseSubtotal : number(quote.subtotal ?? quote.total);
  const finalTotal = quote.total != null ? number(quote.total)
    : items.length ? totals.total + number(quote.legacyTotalAdjustment) : number(quote.totalNumber);
  const historicalAdjustment = items.length ? finalTotal - totals.total : 0;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Clever Connection';
  workbook.calcProperties.fullCalcOnLoad = true;
  const itemSheet = workbook.addWorksheet('Itens do orçamento', {
    views: [{ state: 'frozen', xSplit: 2, ySplit: 1, zoomScale: 85 }],
    properties: { defaultRowHeight: 16 },
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  const infoSheet = workbook.addWorksheet('Dados do orçamento', {
    views: [{ state: 'frozen', ySplit: 1, zoomScale: 90 }], properties: { defaultRowHeight: 18 },
  });
  infoSheet.columns = [{ header: 'Campo', key: 'field', width: 32 }, { header: 'Informação', key: 'value', width: 72 }];
  const infoRows = new Map();
  const addInfo = (label, value, format) => {
    const row = infoSheet.addRow([label, value]);
    infoRows.set(label, row.number);
    row.getCell(1).font = { bold: true, color: { argb: 'FF334155' } };
    row.alignment = { vertical: 'middle', wrapText: true };
    row.height = Math.max(18, Math.max(wrappedLineCount(label, 30), wrappedLineCount(value, 70)) * 12 + 3);
    if (format) row.getCell(2).numFmt = format;
    return row;
  };
  [
    ['PO', quote.poNumber || 'Pendente'], ['Projeto', quote.title || ''],
    ['Cliente / empresa', quote.clientCompany || ''], ['Responsável do cliente', quote.clientName || ''],
    ['E-mail do cliente', quote.clientEmail || ''], ['Telefone do cliente', quote.clientPhone || ''],
    ['Contato interno', quote.contactName || ''], ['E-mail do contato interno', quote.contactEmail || ''],
    ['Telefone do contato interno', quote.contactPhone || ''], ['Categoria', quote.category || ''],
    ['Status', quote.status || ''], ['Aprovação', quote.approvalStatus || ''],
    ['Condição / execução', quote.condition || ''], ['Validade', formatDate(quote.validUntil)],
    ['Prazo de entrega (dias)', quote.deliveryTime || ''], ['Pagamento (dias)', quote.paymentTerms || ''],
    ['Dias de execução da equipe', quote.teamExecutionDays ?? ''],
    ['Criado em', formatDate(quote.createdAt)], ['Atualizado em', formatDate(quote.updatedAt)],
    ['Quantidade de itens', items.length], ['Exibir valores no orçamento', quote.showItemValues ? 'Sim' : 'Não'],
  ].forEach(([label, value]) => addInfo(label, value));
  addInfo('Subtotal base', subtotal, currencyFormat);
  addInfo('Desconto', discount, currencyFormat);
  addInfo('Imposto materiais', taxRate / 100, percentFormat);
  addInfo('Imposto serviços', serviceTaxRate / 100, percentFormat);
  addInfo('Margem materiais', materialMarginRate / 100, percentFormat);
  addInfo('Valor dos impostos', items.length ? totals.taxValue : '', currencyFormat);
  addInfo('Valor da margem', items.length ? totals.marginValue : '', currencyFormat);
  addInfo('Total da composição dos itens', items.length ? totals.total : '', currencyFormat);
  addInfo('Ajuste de preservação do valor original', historicalAdjustment, currencyFormat);
  const totalRow = addInfo('Total do orçamento', finalTotal, currencyFormat);
  totalRow.font = { bold: true, color: { argb: 'FF155E57' } };
  totalRow.eachCell(cell => { cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2F2EE' } }; });
  addInfo('Cálculo dos materiais', 'Valor base + imposto; a margem é um acréscimo sobre o valor já com imposto.');
  addInfo('Desconto na tabela', 'Distribuído proporcionalmente entre os itens, antes dos impostos e da margem, conforme o orçamento.');
  addInfo('Valores base e custos', 'Valor base é o preço inserido no orçamento. Custo informado usa o custo salvo do item ou, nos novos materiais, o custo base da QQP. Custos desconhecidos ficam vazios.');
  if (Math.abs(historicalAdjustment) > 0.000001) {
    addInfo('Preservação do orçamento', 'O ajuste reconcilia a composição dos itens com o total original salvo. A exportação preserva o valor do orçamento.');
  }
  addInfo('Escopo', quote.scope || '');
  addInfo('Premissas', quote.notes || '');

  const infoRef = label => `'Dados do orçamento'!$B$${infoRows.get(label)}`;
  const dataRows = items.map((item, index) => {
    const row = index + 2;
    const quantity = number(item.quantity);
    const price = number(item.price);
    const base = price * quantity;
    const allocatedDiscount = baseSubtotal ? discount * base / baseSubtotal : 0;
    const itemTax = item.type === 'servicos' ? serviceTaxRate : taxRate;
    const itemMargin = item.type === 'materiais' ? materialMarginRate : 0;
    const calculated = computeQuoteTotals([{ ...item, price, quantity }], allocatedDiscount, taxRate, serviceTaxRate, 0, materialMarginRate);
    const withTax = base - allocatedDiscount + calculated.taxValue;
    const explicitCost = item.realCost != null && item.realCost !== '';
    const cost = explicitCost ? number(item.realCost)
      : item.type === 'materiais' && quote.materialPriceIsCost === true ? price : null;
    const formula = (f, result) => ({ formula: f, result });
    return [
      index + 1, item.name || '', item.type === 'materiais' ? 'Material' : item.type === 'servicos' ? 'Serviço' : item.type || 'Item',
      item.category || '', item.sku || item.id || '', item.unit || '', quantity, price,
      formula(`G${row}*H${row}`, base),
      formula(`IF(${infoRef('Subtotal base')}=0,0,I${row}/${infoRef('Subtotal base')}*${infoRef('Desconto')})`, allocatedDiscount),
      formula(infoRef(item.type === 'servicos' ? 'Imposto serviços' : 'Imposto materiais'), itemTax / 100),
      formula(`(I${row}-J${row})*K${row}`, calculated.taxValue),
      formula(`I${row}-J${row}+L${row}`, withTax),
      item.type === 'materiais' ? formula(infoRef('Margem materiais'), itemMargin / 100) : 0,
      formula(`M${row}*N${row}`, calculated.marginValue),
      formula(`IF(G${row}=0,0,Q${row}/G${row})`, quantity ? calculated.total / quantity : 0),
      formula(`M${row}+O${row}`, calculated.total),
      cost,
      cost == null ? null : formula(`G${row}*R${row}`, quantity * cost),
    ];
  });
  const summedColumns = new Set([8, 9, 11, 12, 14, 16, 18]);
  itemSheet.columns = columns.map(([, width]) => ({ width }));
  if (dataRows.length) {
    itemSheet.addTable({
      name: 'ItensOrcamento', ref: 'A1', headerRow: true, totalsRow: true,
      style: { theme: 'TableStyleMedium2', showRowStripes: true },
      columns: columns.map(([name], index) => ({ name, filterButton: true,
        ...(index === 0 ? { totalsRowLabel: 'Totais' } : {}),
        ...(summedColumns.has(index) ? { totalsRowFunction: 'sum' } : {}),
      })),
      rows: dataRows,
    });
    // Resultados cacheados mantêm os totais legíveis antes do Excel recalcular.
    for (const index of summedColumns) {
      const letter = itemSheet.getColumn(index + 1).letter;
      const sum = dataRows.reduce((total, row) => total + number(row[index]?.result ?? row[index]), 0);
      itemSheet.getCell(dataRows.length + 2, index + 1).value = {
        formula: `SUBTOTAL(109,${letter}2:${letter}${dataRows.length + 1})`, result: sum,
      };
    }
    itemSheet.getRow(dataRows.length + 2).font = { bold: true };
    const lastRow = dataRows.length + 1;
    [
      ['Subtotal base', 'I', subtotal], ['Valor dos impostos', 'L', totals.taxValue],
      ['Valor da margem', 'O', totals.marginValue], ['Total da composição dos itens', 'Q', totals.total],
    ].forEach(([label, column, result]) => {
      infoSheet.getCell(infoRows.get(label), 2).value = { formula: `SUM('Itens do orçamento'!${column}2:${column}${lastRow})`, result };
    });
    infoSheet.getCell(totalRow.number, 2).value = {
      formula: `B${infoRows.get('Total da composição dos itens')}+B${infoRows.get('Ajuste de preservação do valor original')}`,
      result: finalTotal,
    };
  } else {
    itemSheet.addRow(columns.map(([name]) => name));
  }
  [8, 9, 10, 12, 13, 15, 16, 17, 18, 19].forEach(index => { itemSheet.getColumn(index).numFmt = currencyFormat; });
  [11, 14].forEach(index => { itemSheet.getColumn(index).numFmt = percentFormat; });
  itemSheet.getColumn(7).numFmt = '0.####';
  itemSheet.eachRow((row, index) => {
    if (index === 1) return;
    row.alignment = { vertical: 'middle', wrapText: false };
    const textLines = [2, 4, 5].map(column => {
      const cell = row.getCell(column);
      cell.alignment = { vertical: 'middle', wrapText: true };
      return wrappedLineCount(cell.value, columns[column - 1][1] - 2);
    });
    row.height = Math.max(16, Math.max(...textLines) * 11.5 + 3);
    const quantity = row.getCell(7);
    if (typeof quantity.value === 'number' && Number.isInteger(quantity.value)) quantity.numFmt = '0';
  });
  for (const sheet of [itemSheet, infoSheet]) {
    const header = sheet.getRow(1);
    header.height = 30;
    header.alignment = { vertical: 'middle', wrapText: true };
    header.eachCell(cell => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF192E50' } };
    });
    sheet.eachRow(row => row.eachCell(cell => {
      cell.font = { ...cell.font, name: 'Calibri', size: 10 };
    }));
  }
  [11, 12, 13].forEach(index => {
    itemSheet.getCell(1, index).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF235D88' } };
  });
  [14, 15].forEach(index => {
    itemSheet.getCell(1, index).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF17685F' } };
  });
  return workbook;
};
