import type { WorkSheet } from 'xlsx';
import type { ProductImportRow } from '../core/product.service';

const MAX_ROWS = 500;
export const MAX_PRODUCT_IMPORT_BYTES = 2 * 1024 * 1024;

type ImportSheetErrorCode = 'empty' | 'columns' | 'tooManyRows' | 'tooLarge';

export class ImportSheetError extends Error {
  constructor(readonly code: ImportSheetErrorCode) {
    super(code);
  }
}

const headerAliases = [
  ['pn', 'partnumber', 'numerodapeca', 'codigodapeca', 'codigo', 'productpn'],
  ['descricao', 'description', 'descripcion', 'designation', 'nome', 'name', 'produto'],
  ['fabricante', 'manufacturer', 'fabricant', 'marca']
];

function headerKey(value: string): string {
  return value.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
}

async function readSheet(input: string | ArrayBuffer): Promise<{ sheet: WorkSheet; xlsx: typeof import('xlsx') }> {
  const xlsx = await import('xlsx');
  const book = xlsx.read(input, { type: typeof input === 'string' ? 'string' : 'array', raw: true,
    cellFormula: false, sheetRows: MAX_ROWS + 2, sheets: 0 });
  const sheet = book.Sheets[book.SheetNames[0]];
  const ref = sheet?.['!fullref'] ?? sheet?.['!ref'];
  if (!ref) throw new ImportSheetError('empty');
  const range = xlsx.utils.decode_range(ref);
  if (range.e.r - range.s.r + 1 > MAX_ROWS + 1) throw new ImportSheetError('tooManyRows');
  if (range.e.c - range.s.c + 1 > 100) throw new ImportSheetError('columns');
  return { sheet, xlsx };
}

export async function productImportFileText(file: File): Promise<string> {
  if (file.size > MAX_PRODUCT_IMPORT_BYTES) throw new ImportSheetError('tooLarge');
  const bytes = await file.arrayBuffer();
  if (/\.csv$/i.test(file.name)) {
    const bom = new Uint8Array(bytes, 0, Math.min(2, bytes.byteLength));
    if (bom[0] === 0xff && bom[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
    if (bom[0] === 0xfe && bom[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      return new TextDecoder('windows-1252').decode(bytes);
    }
  }
  const { sheet, xlsx } = await readSheet(bytes);
  return xlsx.utils.sheet_to_csv(sheet, { forceQuotes: true, blankrows: false });
}

export async function parseProductImport(text: string): Promise<ProductImportRow[]> {
  if (!text.trim()) throw new ImportSheetError('empty');
  if (new TextEncoder().encode(text).length > MAX_PRODUCT_IMPORT_BYTES) throw new ImportSheetError('tooLarge');
  const { sheet, xlsx } = await readSheet(text);
  const lines = xlsx.utils.sheet_to_json<string[]>(sheet, {
    header: 1, raw: false, defval: '', blankrows: false
  });
  if (!lines.length) throw new ImportSheetError('empty');

  const header = lines[0].map(headerKey);
  const matches = headerAliases.map(aliases => header
    .map((value, index) => aliases.includes(value) ? index : -1).filter(index => index >= 0));
  const hasHeader = matches.some(found => found.length > 0);
  if (hasHeader && matches.some(found => found.length !== 1)) throw new ImportSheetError('columns');
  if (!hasHeader && lines.some(line => line.length > 3)) throw new ImportSheetError('columns');

  const indexes = hasHeader ? matches.map(([index]) => index) : [0, 1, 2];
  const rows = (hasHeader ? lines.slice(1) : lines).map(line => {
    const [pn, description, manufacturer] = indexes.map(index => (line[index] ?? '').trim());
    return { pn, description, manufacturer };
  }).filter(row => row.pn || row.description || row.manufacturer);
  if (!rows.length) throw new ImportSheetError('empty');
  if (rows.length > MAX_ROWS) throw new ImportSheetError('tooManyRows');
  return rows;
}
