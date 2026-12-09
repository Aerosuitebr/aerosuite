import '@angular/compiler';
import { describe, expect, it, vi } from 'vitest';
import { detalharItemChecklist, ItemChecklistVisivel, OsChecklistInspecaoComponent } from './os-checklist-inspecao.component';

describe('Checklist da OS', () => {
  const boletim: ItemChecklistVisivel = {
    id: '1', categoria: 'BOLETIM', descricao: 'SB-12345 - Inspeção do compressor'
  };

  it('mostra a referência separada sem alterar a descrição original', () => {
    expect(detalharItemChecklist(boletim)).toMatchObject({
      referencia: 'SB-12345', resumo: 'Inspeção do compressor', item: boletim
    });
    expect(detalharItemChecklist({ ...boletim, descricao: 'X'.repeat(120) })).toMatchObject({
      referencia: undefined, resumo: undefined, detalhe: true
    });
  });

  it('conta os itens por categoria e calcula o avanço a partir das marcações salvas', () => {
    const checklist = new OsChecklistInspecaoComponent();
    checklist.itens = [
      { ...boletim, concluidoEm: '2026-12-07T14:00:00' },
      { ...boletim, id: '2' },
      { id: '3', categoria: 'DIRETRIZ', descricao: 'AD-2026-001' }
    ];
    expect(checklist.grupos.map(grupo => [grupo.id, grupo.linhas.length])).toEqual([['BOLETIM', 2], ['DIRETRIZ', 1]]);
    expect([checklist.concluidos, checklist.total, checklist.percentual]).toEqual([1, 3, 33]);
  });

  it('envia a marcação somente em execução editável e espera a confirmação da API', () => {
    const checklist = new OsChecklistInspecaoComponent();
    const marcado = vi.fn();
    checklist.marcado.subscribe(marcado);
    checklist.itens = [boletim];
    const alvo = { checked: true };
    const evento = { target: alvo } as unknown as Event;
    checklist.alterar(boletim, evento);
    expect(marcado).not.toHaveBeenCalled();

    checklist.modo = 'execucao';
    checklist.editavel = true;
    alvo.checked = true;
    checklist.alterar(boletim, evento);
    expect(marcado).toHaveBeenCalledWith({ id: '1', concluido: true });
    expect(alvo.checked).toBe(false);
    expect(checklist.percentual).toBe(0);
  });
});
