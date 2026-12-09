import { CommonModule } from '@angular/common';
import { Component, DestroyRef, Directive, ElementRef, EventEmitter, inject, Input, OnChanges, Output, signal, SimpleChanges } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { forkJoin } from 'rxjs';
import { FinalidadeServicoComplementar, ServicoComplementar, ServicoComplementarOs, ServicosComplementaresService } from '../core/servicos-complementares.service';
import { TranslatePipe } from '../core/translate.pipe';

const normalizarBusca = (texto: string) => texto.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR').trim();

@Directive({ selector: '[appDescricaoTruncada]', standalone: true, exportAs: 'descricaoTruncada' })
class DescricaoTruncadaDirective {
  readonly possuiCorte = signal(false);

  constructor() {
    const elemento = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const observador = new ResizeObserver(() => {
      this.possuiCorte.set(elemento.scrollHeight > elemento.clientHeight);
    });
    observador.observe(elemento);
    inject(DestroyRef).onDestroy(() => observador.disconnect());
  }
}

@Component({
  selector: 'app-os-servicos-complementares',
  standalone: true,
  imports: [CommonModule, DescricaoTruncadaDirective, TranslatePipe],
  templateUrl: './os-servicos-complementares.component.html',
  styleUrl: './os-servicos-complementares.component.scss',
})
export class OsServicosComplementaresComponent implements OnChanges {
  @Input() selecionados: readonly ServicoComplementarOs[] | null = null;
  @Input() somenteLeitura = false;
  @Output() selecionadosChange = new EventEmitter<ServicoComplementarOs[]>();

  private readonly api = inject(ServicosComplementaresService);
  private readonly destroyRef = inject(DestroyRef);
  catalogo: ServicoComplementar[] | null = null;
  private finalidades: FinalidadeServicoComplementar[] = [];
  aberto = false;
  carregando = false;
  erro = false;
  busca = '';
  readonly descricoesExpandidas = new Set<number>();
  private readonly instrucoesAbertas = new Set<number>();
  private selecaoRecolhida: readonly ServicoComplementarOs[] = [];

  ngOnChanges(alteracoes: SimpleChanges): void {
    if (alteracoes['selecionados'] && this.selecionados?.length) this.aberto = true;
    if (!this.somenteLeitura && this.catalogo === null && !this.erro) this.carregar();
  }

  get opcoes(): ServicoComplementar[] {
    const ativos = this.somenteLeitura ? [] : (this.catalogo ?? []);
    const porId = new Map(ativos.map(servico => [servico.id, servico]));
    for (const item of this.selecionados ?? []) {
      const servico = porId.get(item.servicoId);
      porId.set(item.servicoId, {
        id: item.servicoId,
        nome: item.nome,
        descricao: servico?.descricao ?? null,
        finalidade: servico?.finalidade,
        ativo: !!servico,
      });
    }
    const busca = normalizarBusca(this.busca);
    return [...porId.values()].filter(item =>
      normalizarBusca(item.nome + ' ' + (item.descricao ?? '')).includes(busca));
  }

  get grupos() {
    const opcoes = this.opcoes;
    const grupos = [...this.finalidades, { id: null, nome: 'Sem finalidade definida' }];
    return grupos.map(grupo => ({
      ...grupo, itens: opcoes.filter(item => (item.finalidade ?? null) === grupo.id),
    })).filter(grupo => grupo.itens.length);
  }

  carregar(): void {
    if (this.carregando) return;
    this.carregando = true;
    this.erro = false;
    forkJoin({ catalogo: this.api.opcoesOs(), finalidades: this.api.listarFinalidades() })
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: ({ catalogo, finalidades }) => {
          this.catalogo = catalogo;
          this.finalidades = finalidades;
          this.carregando = false;
        },
        error: () => { this.erro = true; this.carregando = false; },
      });
  }

  alternar(aberto: boolean): void {
    this.aberto = aberto;
    if (this.somenteLeitura) return;
    if (aberto) {
      if (this.catalogo === null) this.carregar();
      if (this.selecaoRecolhida.length) this.selecionadosChange.emit([...this.selecaoRecolhida]);
      this.selecaoRecolhida = [];
    } else {
      this.busca = '';
      this.selecaoRecolhida = this.selecionados ?? [];
      if (this.selecaoRecolhida.length) this.selecionadosChange.emit([]);
    }
  }

  get totalSelecionados(): string {
    return String(this.selecionados?.length || 0);
  }

  get comInstrucoes(): number {
    return (this.selecionados ?? []).filter(item => !!item.observacao?.trim()).length;
  }

  get totalComInstrucoes(): string {
    return String(this.comInstrucoes);
  }

  selecao(id: number): ServicoComplementarOs | undefined {
    return this.selecionados?.find(servico => servico.servicoId === id);
  }

  selecionar(servico: ServicoComplementar, marcado: boolean): void {
    const atuais = this.selecionados ?? [];
    if (!marcado) this.instrucoesAbertas.delete(servico.id);
    this.selecionadosChange.emit(marcado
      ? [...atuais, { servicoId: servico.id, nome: servico.nome, observacao: null }]
      : atuais.filter(item => item.servicoId !== servico.id));
  }

  instrucoesVisiveis(id: number): boolean {
    return this.instrucoesAbertas.has(id) || !!this.selecao(id)?.observacao?.trim();
  }

  abrirInstrucoes(id: number, evento: Event): void {
    this.instrucoesAbertas.add(id);
    const artigo = (evento.currentTarget as HTMLElement | null)?.closest('article');
    setTimeout(() => artigo?.querySelector('textarea')?.focus());
  }

  observar(id: number, observacao: string): void {
    this.selecionadosChange.emit((this.selecionados ?? []).map(item =>
      item.servicoId === id ? { ...item, observacao } : item));
  }

  alternarDescricao(id: number): void {
    if (!this.descricoesExpandidas.delete(id)) this.descricoesExpandidas.add(id);
  }

  porId(_indice: number, servico: ServicoComplementar): number { return servico.id; }
  porFinalidade(_indice: number, grupo: { id: string | null }): string | null { return grupo.id; }
}
