import { describe, expect, it } from 'vitest';
import { utils, write } from 'xlsx';
import { readInvoiceReceiptFile } from './invoice-receipt-file';

describe('arquivo de recebimento da invoice', () => {
  it('preserva os zeros do P/N, decimais e dados de rastreio em CSV', async () => {
    const file = new File(['P/N;Quantidade;Linha;Série;Localização\n00123;1;4;SN-001;A-2\nPN-2;1,25;;;'],
      'entrada.csv');
    await expect(readInvoiceReceiptFile(file)).resolves.toEqual([
      { pn: '00123', quantidade: 1, linhaInvoice: 4, serial: 'SN-001', localizacao: 'A-2' },
      { pn: 'PN-2', quantidade: 1.25, linhaInvoice: null, serial: null, localizacao: null }
    ]);
  });

  it('usa o P/N formatado e a quantidade numérica no Excel', async () => {
    const sheet = utils.aoa_to_sheet([['Quantidade', 'P/N'], [1000, 45]]);
    sheet.A2.z = '#,##0.00';
    sheet.B2.z = '00000';
    const workbook = utils.book_new(sheet, 'Recebimento');
    const file = new File([write(workbook, { type: 'array', bookType: 'xlsx' })], 'entrada.xlsx');
    const [row] = await readInvoiceReceiptFile(file);
    expect([row.pn, row.quantidade]).toEqual(['00045', 1000]);
  });

  it('recusa uma linha de invoice fracionária', async () => {
    const file = new File(['P/N;Quantidade;Linha\nPN-1;1;1,5'], 'entrada.csv');
    await expect(readInvoiceReceiptFile(file)).rejects.toMatchObject({ code: 'columns' });
  });
});
