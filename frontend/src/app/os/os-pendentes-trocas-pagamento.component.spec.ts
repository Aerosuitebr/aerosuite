import '@angular/compiler';
import { describe, expect, it } from 'vitest';
import { OSPendenteTrocaPagamento } from '../core/os.service';
import { faixaPendencia, filtrarPagamentos, resumirPendencias } from './os-pendentes-trocas-pagamento.component';

const ordens: OSPendenteTrocaPagamento[] = [
  { id: 70, idOs: 1212, clienteNome: 'Oficina São João', numOsOriginal: 'TE-88',
    itensPendentesPagamento: 2, itensConfirmados: 1, itensPendentesSemValor: 1, valorPendente: 450 },
  { id: 71, idOs: 1213, clienteNome: 'Oficina Azul',
    itensPendentesPagamento: 0, itensConfirmados: 2, itensPendentesSemValor: 0, valorPendente: null }
];

describe('Fila de pagamentos de troca eventual', () => {
  it('mantém os totais da fila e distingue valores ausentes', () => {
    expect(resumirPendencias(ordens)).toEqual({ ordens: 1, itens: 2, centavos: 45000, semValor: 1, clientes: 1 });
  });

  it('prioriza idade, depois valor, e mantém clientes repetidos como um', () => {
    const base = ordens[0];
    const lista = [
      { ...base, id: 72, diasPendencia: 0, valorPendente: 1000 },
      { ...base, id: 73, diasPendencia: 7, valorPendente: 240 },
      { ...base, id: 74, diasPendencia: 7, valorPendente: 450 },
      ordens[1]
    ];
    expect(filtrarPagamentos(lista, 'todos', '').map(os => os.id)).toEqual([74, 73, 72, 71]);
    expect(resumirPendencias(lista).clientes).toBe(1);
    expect([0, 3, 7, null].map(faixaPendencia)).toEqual(['recente', 'atencao', 'critica', 'sem-data']);
  });

  it('encontra OS, cliente sem acentos e código original', () => {
    for (const busca of ['OS 1212', '#1212', 'sao joao', 'te-88']) {
      expect(filtrarPagamentos(ordens, 'todos', busca).map(os => os.id)).toEqual([70]);
    }
  });

  it('só trata como confirmado o pagamento de uma OS sem itens pendentes', () => {
    expect(filtrarPagamentos(ordens, 'confirmado', '').map(os => os.id)).toEqual([71]);
    expect(filtrarPagamentos(ordens, 'pendente', '').map(os => os.id)).toEqual([70]);
    expect(filtrarPagamentos(ordens, 'todos', '')).toHaveLength(2);
  });

  it('alterna o critério de ordenação e deixa valores e datas ausentes por último', () => {
    const base = ordens[0];
    const lista = [
      { ...base, id: 72, diasPendencia: 0, valorPendente: 500 },
      { ...base, id: 73, diasPendencia: 214, valorPendente: 25 },
      { ...base, id: 74, diasPendencia: null, valorPendente: null }
    ];
    const ids = (ordem: Parameters<typeof filtrarPagamentos>[3]) =>
      filtrarPagamentos(lista, 'pendente', '', ordem).map(os => os.id);
    expect(ids('mais-antigas')).toEqual([73, 72, 74]);
    expect(ids('mais-recentes')).toEqual([72, 73, 74]);
    expect(ids('maior-valor')).toEqual([72, 73, 74]);
    expect(ids('menor-valor')).toEqual([73, 72, 74]);
  });
});
