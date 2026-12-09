import type { LinhaRecebimentoInvoice } from '../../core/estoque.service';

const MAX_ROWS = 200;
const MAX_FILE = 2 * 1024 * 1024;

export class InvoiceReceiptFileError extends Error {
  constructor(readonly code: 'file' | 'columns' | 'size' | 'empty' | 'xml') { super(code); }
}

const headers = {
  pn: ['pn', 'partnumber', 'codigo', 'codigoproduto', 'cprod'],
  quantity: ['quantidade', 'quantidaderecebida', 'qtd', 'qty', 'quantity', 'qcom'],
  line: ['linha', 'linhainvoice', 'invoiceline'],
  serial: ['serie', 'serial', 'serialnumber', 'numeroserie', 'sn'],
  location: ['localizacao', 'location']
};

function quantity(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const text = String(value ?? '').trim();
  return /^\d+(?:[.,]\d+)?$/.test(text) && Number.isFinite(Number(text.replace(',', '.')))
    ? Number(text.replace(',', '.')) : null;
}

export function parseInvoiceReceiptXml(text: string): LinhaRecebimentoInvoice[] {
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw new InvoiceReceiptFileError('xml');
  const document = new DOMParser().parseFromString(text, 'application/xml');
  const invoices = document.getElementsByTagNameNS('*', 'infNFe');
  if (document.querySelector('parsererror') || invoices.length !== 1) {
    throw new InvoiceReceiptFileError('xml');
  }
  const items = Array.from(invoices[0].children).filter(child => child.localName === 'det');
  if (!items.length) throw new InvoiceReceiptFileError('empty');
  if (items.length > MAX_ROWS) throw new InvoiceReceiptFileError('size');
  return items.map(item => {
    const fields = Array.from(Array.from(item.children).find(child => child.localName === 'prod')?.children ?? []);
    return {
      pn: fields.find(field => field.localName === 'cProd')?.textContent?.trim() ?? '',
      quantidade: quantity(fields.find(field => field.localName === 'qCom')?.textContent),
      linhaInvoice: null, serial: null, localizacao: null
    };
  });
}

export async function readInvoiceReceiptFile(file: File): Promise<LinhaRecebimentoInvoice[]> {
  if (file.size > MAX_FILE) throw new InvoiceReceiptFileError('size');
  if (/\.xml$/i.test(file.name)) return parseInvoiceReceiptXml(await file.text());
  if (!/\.(xlsx|xls|csv)$/i.test(file.name)) throw new InvoiceReceiptFileError('file');
  const xlsx = await import('xlsx');
  const bytes = await file.arrayBuffer();
  let book: ReturnType<typeof xlsx.read>;
  if (/\.csv$/i.test(file.name)) {
    let text: string;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
    catch { text = new TextDecoder('windows-1252').decode(bytes); }
    book = xlsx.read(text, { type: 'string', raw: true, sheets: 0, sheetRows: MAX_ROWS + 2 });
  } else {
    book = xlsx.read(bytes, { type: 'array', sheets: 0, sheetRows: MAX_ROWS + 2 });
  }
  const sheet = book.Sheets[book.SheetNames[0]];
  const ref = sheet?.['!fullref'] ?? sheet?.['!ref'];
  if (!ref) throw new InvoiceReceiptFileError('empty');
  const range = xlsx.utils.decode_range(ref);
  if (range.e.r - range.s.r > MAX_ROWS) throw new InvoiceReceiptFileError('size');
  if (range.e.c - range.s.c >= 100) throw new InvoiceReceiptFileError('columns');
  const cell = (r: number, c: number) => c < 0 ? undefined : sheet[xlsx.utils.encode_cell({ r, c })];
  const formatted = (r: number, c: number) => {
    const item = cell(r, c);
    return item ? xlsx.utils.format_cell(item).trim() : '';
  };
  const columns = Array.from({ length: range.e.c - range.s.c + 1 }, (_, i) => range.s.c + i);
  const titles = columns.map(column => formatted(range.s.r, column)
    .toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, ''));
  const columnFor = (key: keyof typeof headers) => {
    const matches = columns.filter((_, index) => headers[key].includes(titles[index]));
    if (matches.length > 1) throw new InvoiceReceiptFileError('columns');
    return matches[0] ?? -1;
  };
  const pn = columnFor('pn');
  const qty = columnFor('quantity');
  if (pn < 0 || qty < 0) throw new InvoiceReceiptFileError('columns');
  const line = columnFor('line');
  const serial = columnFor('serial');
  const location = columnFor('location');
  const rows: LinhaRecebimentoInvoice[] = [];
  for (let r = range.s.r + 1; r <= range.e.r; r++) {
    if (![pn, qty, line, serial, location].some(c => formatted(r, c))) continue;
    const rawLine = formatted(r, line);
    const parsedLine = Number(rawLine);
    if (rawLine && (!/^\d+$/.test(rawLine) || !Number.isSafeInteger(parsedLine)
        || parsedLine < 1 || parsedLine > 2147483647)) throw new InvoiceReceiptFileError('columns');
    rows.push({
      pn: formatted(r, pn), quantidade: quantity(cell(r, qty)?.v),
      linhaInvoice: rawLine ? parsedLine : null,
      serial: formatted(r, serial) || null, localizacao: formatted(r, location) || null
    });
  }
  if (!rows.length) throw new InvoiceReceiptFileError('empty');
  return rows;
}
