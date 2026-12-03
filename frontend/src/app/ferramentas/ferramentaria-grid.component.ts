import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges, TemplateRef } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Calibracao, Contexto, ItemFerramenta, Pendente } from './ferramentas.service';

export interface LinhaOperacional {
  id: string;
  codigo: string;
  descricao: string;
  status: string;
  responsavel?: string;
  osId?: number;
  osNumero?: string;
  prazo?: string;
  pns?: string[];
  alerta?: boolean;
  item?: ItemFerramenta;
  pendente?: Pendente;
  ciclo?: Calibracao;
}

type Coluna = 'descricao' | 'status' | 'responsavel' | 'osNumero' | 'prazo';

@Component({
  selector: 'app-ferramentaria-grid',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './ferramentaria-grid.component.html',
  styleUrl: './ferramentaria-grid.component.scss'
})
export class FerramentariaGridComponent implements OnChanges {
  @Input() linhas: LinhaOperacional[] = [];
  @Input() ordens: Contexto['ordens'] = [];
  @Input() filtro = 'TODOS';
  @Input() osId: number | null = null;
  @Output() osIdChange = new EventEmitter<number | null>();
  @Input() carregando = false;
  @Input() sincronizado = false;
  @Input() acoes?: TemplateRef<{ $implicit: LinhaOperacional }>;
  @Input() acaoVazia?: TemplateRef<unknown>;
  @Input() acaoOs?: TemplateRef<{ $implicit: number }>;
  @Input() limparIndicador?: () => void;

  busca = '';
  status = '';
  responsavel = '';
  pn = '';
  selecionadas: LinhaOperacional[] = [];
  pagina = 1;
  readonly tamanho = 10;
  readonly colunas: { chave: Coluna; nome: string }[] = [
    { chave: 'descricao', nome: 'Instrumento' },
    { chave: 'status', nome: 'Status' },
    { chave: 'responsavel', nome: 'Responsável' },
    { chave: 'osNumero', nome: 'OS' },
    { chave: 'prazo', nome: 'Prazo' }
  ];
  ordenacao?: Coluna;
  crescente = true;
  opcoesStatus: string[] = [];
  responsaveis: string[] = [];
  pns: string[] = [];
  sugestoes: string[] = [];
  private readonly comparador = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });

  ngOnChanges(mudancas: SimpleChanges) {
    if (mudancas['linhas']) {
      this.opcoesStatus = this.opcoes(this.linhas.map(linha => linha.status));
      this.responsaveis = this.opcoes(this.linhas.map(linha => linha.responsavel));
      this.pns = this.opcoes(this.linhas.flatMap(linha => linha.pns || []));
      this.sugestoes = this.opcoes(this.linhas.flatMap(linha => [
        linha.codigo, linha.descricao, linha.responsavel, linha.osNumero, ...(linha.pns || [])
      ]));
    }
    const reiniciar = !!(mudancas['filtro'] || mudancas['osId']);
    if (reiniciar || mudancas['linhas']) this.atualizar(reiniciar);
  }

  private opcoes(valores: (string | undefined)[]) {
    return [...new Set(valores.filter((valor): valor is string => !!valor))].sort(this.comparador.compare);
  }

  private normalizar(valor: string) {
    return valor.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{M}/gu, '');
  }

  get sugestoesBusca() {
    const termo = this.normalizar(this.busca.trim());
    return termo ? this.sugestoes.filter(valor => this.normalizar(valor).includes(termo)).slice(0, 8) : [];
  }

  atualizar(reiniciar = true) {
    const termos = this.normalizar(this.busca.trim()).split(/\s+/).filter(Boolean);
    this.selecionadas = this.linhas.filter(linha => {
      const disponivelParaOs = this.filtro === 'DISPONIVEL' && !linha.osId && !!linha.item;
      if (this.osId && linha.osId !== this.osId && !disponivelParaOs) return false;
      if (this.status && linha.status !== this.status) return false;
      if (this.responsavel && linha.responsavel !== this.responsavel) return false;
      if (this.pn && !linha.pns?.includes(this.pn)) return false;
      const texto = this.normalizar([linha.codigo, linha.descricao, linha.status, linha.responsavel,
        linha.osNumero && 'OS ' + linha.osNumero, ...(linha.pns || [])].join(' '));
      return termos.every(termo => texto.includes(termo));
    });
    const coluna = this.ordenacao;
    if (coluna) {
      this.selecionadas.sort((a, b) => {
        const primeiro = a[coluna];
        const segundo = b[coluna];
        if (!primeiro || !segundo) return Number(!primeiro) - Number(!segundo);
        return (this.crescente ? 1 : -1) * this.comparador.compare(primeiro, segundo);
      });
    }
    this.pagina = reiniciar ? 1 : Math.min(this.pagina, this.totalPaginas);
  }

  ordenar(coluna: Coluna) {
    this.crescente = this.ordenacao !== coluna || !this.crescente;
    this.ordenacao = coluna;
    this.atualizar();
  }

  get temFiltros() {
    return !!(this.busca || this.osId || this.status || this.responsavel || this.pn || this.filtro !== 'TODOS');
  }

  limpar() {
    this.busca = this.status = this.responsavel = this.pn = '';
    this.osId = null;
    this.osIdChange.emit(null);
    this.limparIndicador?.();
    this.atualizar();
  }

  get ordemListada() { return this.ordens.some(ordem => ordem.id === this.osId); }
  get fim() { return Math.min(this.inicio + this.tamanho, this.selecionadas.length); }
  get totalPaginas() { return Math.max(1, Math.ceil(this.selecionadas.length / this.tamanho)); }
  get inicio() { return (this.pagina - 1) * this.tamanho; }
  identificar(_: number, linha: LinhaOperacional) { return linha.id; }
}
