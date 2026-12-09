import { describe, expect, it } from 'vitest';
import { utils, write } from 'xlsx';
import { parseProductImport, productImportFileText } from './product-import-sheet';

describe('Importação de produtos', () => {
  it('preserva zeros e delimitadores entre aspas no CSV', async () => {
    const rows = await parseProductImport('P/N;Descrição;Fabricante\r\n00123;"Anel; borracha";ACME');
    expect(rows).toEqual([{ pn: '00123', description: 'Anel; borracha', manufacturer: 'ACME' }]);
  });

  it('lê dados colados do Excel e preserva campos ausentes para a prévia', async () => {
    const rows = await parseProductImport('Part Number\tDescription\tManufacturer\nPN-01\tArruela\tACME\nPN-02\t\tACME');
    expect(rows[1]).toEqual({ pn: 'PN-02', description: '', manufacturer: 'ACME' });
  });

  it('lê CSV com acentos salvo pelo Excel no formato Windows-1252', async () => {
    const csv = 'P/N;Descrição;Fabricante\r\n00123;Peça;Aviação';
    const bytes = Uint8Array.from(csv, character => character.charCodeAt(0));
    const file = new File([bytes], 'produtos.csv');
    await expect(parseProductImport(await productImportFileText(file))).resolves.toEqual([
      { pn: '00123', description: 'Peça', manufacturer: 'Aviação' }
    ]);
  });

  it('lê o número formatado na primeira aba do arquivo Excel', async () => {
    const sheet = utils.aoa_to_sheet([
      ['Descrição', 'Fabricante', 'P/N'],
      ['Arruela', 'ACME', 123]
    ]);
    sheet.C2.z = '00000';
    const book = utils.book_new(sheet, 'Produtos');
    utils.book_append_sheet(book, utils.aoa_to_sheet([['Outro conteúdo']]), 'Resumo');
    const bytes: ArrayBuffer = write(book, { type: 'array', bookType: 'xlsx' });
    const text = await productImportFileText(new File([bytes], 'produtos.xlsx'));
    await expect(parseProductImport(text)).resolves.toEqual([
      { pn: '00123', description: 'Arruela', manufacturer: 'ACME' }
    ]);
  });

  it('rejeita cabeçalhos incompletos e um lote acima do limite', async () => {
    await expect(parseProductImport('P/N;Fabricante\nPN-1;ACME')).rejects.toMatchObject({ code: 'columns' });
    const rows = Array.from({ length: 501 }, (_, i) => `PN-${i};Arruela;ACME`);
    await expect(parseProductImport(['P/N;Descrição;Fabricante', ...rows].join('\n')))
      .rejects.toMatchObject({ code: 'tooManyRows' });
  });
});
