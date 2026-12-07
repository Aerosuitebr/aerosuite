import '@angular/compiler';
import { describe, expect, it } from 'vitest';
import { opcoesTipoServicoOs, TipoServico } from './tipos-servico.service';

const legado: TipoServico = { id: 3, nome: 'INSPEÇÃO 1800  HORAS' };
const parker: TipoServico = {
  id: 14, nome: 'Inspeção 1800 horas', fabricanteId: 17, fabricanteNome: 'PARKER',
  checklistObrigatorio: [{ categoria: 'INSPECAO', descricao: 'Item obrigatório' }]
};
const catalogo = [legado, parker];

describe('tipos de serviço na OS', () => {
  it('oferece a inspeção configurada no lugar do homônimo genérico para o mesmo fabricante', () => {
    expect(opcoesTipoServicoOs(catalogo, 17, null)).toMatchObject([
      { id: 14, rotulo: 'Inspeção 1800 horas · PARKER' }
    ]);
  });

  it('mantém a seleção antiga visível e distingue os dois tipos pelo rótulo', () => {
    expect(opcoesTipoServicoOs(catalogo, 17, 3)).toMatchObject([
      { id: 3, rotulo: 'INSPEÇÃO 1800  HORAS · Sem checklist' },
      { id: 14, rotulo: 'Inspeção 1800 horas · PARKER' }
    ]);
  });

  it('filtra a variante de outro fabricante', () => {
    expect(opcoesTipoServicoOs(catalogo, 1, null).map(tipo => tipo.id)).toEqual([3]);
  });
});
