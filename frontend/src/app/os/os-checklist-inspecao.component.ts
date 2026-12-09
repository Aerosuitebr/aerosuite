import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { categoriasInspecao, ItemObrigatorio, ItemChecklistInspecao } from '../core/tipos-servico.service';

export type ItemChecklistVisivel = ItemObrigatorio & Partial<ItemChecklistInspecao>;

const icones = { INSPECAO: 'pi-wrench', BOLETIM: 'pi-file', DIRETRIZ: 'pi-shield' };
const tiposCurtos = { INSPECAO: 'Serviço', BOLETIM: 'Boletim', DIRETRIZ: 'AD/DA' };
type FiltroChecklist = 'todos' | 'pendentes' | 'concluidos';
type CategoriaChecklist = ItemObrigatorio['categoria'] | 'todas';
const normalizar = (texto: string) => texto.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR').trim();
const faixaProgresso = (concluidos: number, total: number) => {
  const proporcao = total ? concluidos / total : 0;
  if (proporcao === 1) return 'completo';
  if (proporcao >= .7) return 'avancado';
  if (proporcao >= .3) return 'intermediario';
  return 'inicial';
};

@Component({
  selector: 'app-os-checklist-inspecao',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <section class="checklist" *ngIf="total" [attr.aria-label]="modo === 'execucao' ? 'Checklist de execução' : 'Checklist do serviço'">
      <header class="cabecalho">
        <h4>Checklist obrigatório</h4>
        <span class="obrigatorio"><i class="pi pi-lock" aria-hidden="true"></i> Obrigatório para concluir a OS</span>
      </header>

      <div class="progresso" [attr.data-faixa]="faixaGeral">
        <div class="progresso-texto" aria-live="polite" aria-atomic="true">
          <div>
            <strong>{{ concluidos }} de {{ total }} {{ total === 1 ? 'item concluído' : 'itens concluídos' }}</strong>
            <span class="pendentes">{{ total - concluidos }} {{ total - concluidos === 1 ? 'pendente' : 'pendentes' }}</span>
          </div>
          <span class="percentual">{{ percentual }}%</span>
        </div>
        <progress aria-label="Progresso do checklist" [value]="concluidos" [max]="total"></progress>
      </div>

      <p class="contexto" *ngIf="modo !== 'execucao'">
        <i class="pi pi-info-circle" aria-hidden="true"></i>
        {{ modo === 'previa'
          ? 'Este checklist ficará disponível para os técnicos durante a execução da ordem de serviço.'
          : 'Acompanhe ou marque os itens na seção de execução da OS.' }}
      </p>

      <div class="controles">
        <label class="busca">
          <span class="visualmente-oculto">Buscar no checklist</span>
          <i class="pi pi-search" aria-hidden="true"></i>
          <input type="search" placeholder="Buscar referência ou descrição" [ngModel]="busca"
            [ngModelOptions]="{standalone: true}" (ngModelChange)="busca = $event; atualizarGrupos()">
        </label>
        <label class="categoria">
          <span class="visualmente-oculto">Categoria do checklist</span>
          <select [ngModel]="categoria" [ngModelOptions]="{standalone: true}" (ngModelChange)="categoria = $event; atualizarGrupos()">
            <option value="todas">Todas as categorias</option>
            <option *ngFor="let grupo of grupos" [value]="grupo.id">{{ grupo.nome }} ({{ grupo.total }})</option>
          </select>
        </label>
      </div>
      <div class="filtros" role="group" aria-label="Situação dos itens" *ngIf="modo !== 'previa'">
        <button type="button" *ngFor="let opcao of filtros" [attr.aria-pressed]="filtro === opcao.id"
          (click)="filtro = opcao.id; atualizarGrupos()">
          {{ opcao.nome }} <span>{{ opcao.id === 'todos' ? total : opcao.id === 'pendentes' ? total - concluidos : concluidos }}</span>
        </button>
      </div>
      <p class="resultado" role="status" *ngIf="filtrando">{{ quantidadeVisivel }} de {{ total }} {{ total === 1 ? 'item' : 'itens' }} na visualização</p>
      <p class="sem-resultados" *ngIf="!quantidadeVisivel">
        {{ filtro === 'pendentes' && !filtrandoTexto && concluidos === total
          ? 'Todos os itens obrigatórios foram concluídos.'
          : 'Nenhum item corresponde à busca e aos filtros.' }}
        <button type="button" (click)="limparFiltros()">Mostrar todos os itens</button>
      </p>

      <div class="grupos">
        <details class="grupo" *ngFor="let grupo of gruposVisiveis; first as primeiro; trackBy: identificarGrupo"
          [open]="primeiro || filtrando">
          <summary>
            <i class="pi pi-chevron-right seta" aria-hidden="true"></i>
            <i class="pi categoria-icone" [ngClass]="grupo.icone" aria-hidden="true"></i>
            <div class="resumo-grupo">
              <strong>{{ grupo.nome }}</strong>
              <span class="total-grupo">
                {{ grupo.concluidos }}/{{ grupo.total }} concluídos
                <ng-container *ngIf="grupo.linhas.length !== grupo.total"> · {{ grupo.linhas.length }} na visualização</ng-container>
              </span>
            </div>
            <span class="quantidade">{{ grupo.total }} {{ grupo.total === 1 ? 'item' : 'itens' }}</span>
            <progress class="progresso-grupo" [attr.data-faixa]="grupo.faixa" [attr.aria-label]="'Progresso de ' + grupo.nome"
              [value]="grupo.concluidos" [max]="grupo.total"></progress>
          </summary>

          <ul class="itens">
            <li *ngFor="let linha of grupo.linhas; trackBy: identificarLinha" [class.concluido]="linha.item.concluidoEm">
              <label class="linha" [class.editavel]="modo === 'execucao' && editavel">
                <span class="alvo">
                  <input type="checkbox" [checked]="!!linha.item.concluidoEm" [disabled]="modo !== 'execucao' || !editavel"
                    [attr.aria-label]="linha.item.descricao" (change)="alterar(linha.item, $event)">
                </span>
                <span class="texto">
                  <strong class="truncado" [title]="linha.item.descricao">{{ linha.referencia || linha.item.descricao }}</strong>
                  <small *ngIf="linha.resumo" class="truncado" [title]="linha.resumo">{{ linha.resumo }}</small>
                  <span class="tipo-item" [attr.data-tipo]="grupo.id"><i class="pi" [ngClass]="grupo.icone" aria-hidden="true"></i> {{ grupo.tipo }}</span>
                  <small *ngIf="linha.item.concluidoEm && linha.item.concluidoPorNome">Concluído por {{ linha.item.concluidoPorNome }}</small>
                </span>
              </label>
              <details *ngIf="linha.detalhe" class="descricao">
                <summary>Descrição completa</summary>
                <p>{{ linha.item.descricao }}</p>
              </details>
            </li>
          </ul>
        </details>
      </div>
    </section>
  `,
  styles: [`
    :host { display:block; min-width:0 }
    .checklist { padding:clamp(.8rem,2vw,1.25rem); border:1px solid var(--surface-border); border-radius:14px; background:var(--surface-card); color:var(--text-color) }
    .cabecalho,.progresso-texto { display:flex; align-items:center; justify-content:space-between; gap:.5rem 1rem; flex-wrap:wrap }
    .cabecalho h4 { margin:0; font-size:1.15rem }
    .obrigatorio { display:inline-flex; align-items:center; gap:.4rem; padding:.3rem .65rem; border-radius:1rem; background:#fff0d3; color:#783a00; font-size:.8rem; font-weight:650 }
    .progresso { margin-top:.85rem; padding:.75rem .9rem; border-radius:9px; border:1px solid var(--surface-border); background:var(--surface-ground) }
    .progresso-texto { font-size:.95rem; margin-bottom:.55rem }
    .pendentes { display:block; font-size:.8rem; color:var(--text-color-secondary); margin-top:.15rem }
    .percentual { color:var(--cor-progresso); font-size:1.6rem; font-weight:750; font-variant-numeric:tabular-nums }
    [data-faixa='inicial'] { --cor-progresso:#c1293f }
    [data-faixa='intermediario'] { --cor-progresso:#9a6100 }
    [data-faixa='avancado'] { --cor-progresso:#2263c4 }
    [data-faixa='completo'] { --cor-progresso:#16804a }
    progress { display:block; width:100%; height:.7rem; appearance:none; border:0; border-radius:1rem;
      background:color-mix(in srgb,var(--cor-progresso) 14%,var(--surface-card)); accent-color:var(--cor-progresso) }
    progress::-webkit-progress-bar { background:transparent; border-radius:inherit }
    progress::-webkit-progress-value { background:var(--cor-progresso); border-radius:inherit }
    progress::-moz-progress-bar { background:var(--cor-progresso); border-radius:inherit }
    .contexto { display:flex; align-items:baseline; gap:.5rem; margin:.75rem 0; padding:.55rem .7rem; border-inline-start:3px solid var(--primary-color); font-size:.88rem; color:var(--text-color-secondary) }
    .controles { display:flex; flex-wrap:wrap; gap:.55rem; margin-top:.8rem }
    .busca,.categoria { position:relative; min-width:0; flex:1 1 13rem }
    .busca i { position:absolute; inset-inline-start:.7rem; top:.8rem; pointer-events:none; color:var(--text-color-secondary) }
    .controles input,.controles select { width:100%; min-height:42px; padding:.45rem .65rem; border:1px solid var(--surface-border);
      border-radius:.5rem; background:var(--surface-ground); color:var(--text-color); font:inherit; font-size:.88rem }
    .controles input { padding-inline-start:2rem }
    .filtros { display:flex; flex-wrap:wrap; gap:.35rem; margin-top:.55rem }
    .filtros button,.sem-resultados button { min-height:36px; padding:.3rem .55rem; border:1px solid var(--surface-border);
      border-radius:.5rem; background:var(--surface-card); color:var(--text-color); font:inherit; font-size:.8rem; cursor:pointer }
    .filtros button[aria-pressed='true'] { border-color:var(--primary-color); background:color-mix(in srgb,var(--primary-color) 9%,var(--surface-card)); font-weight:700 }
    .filtros button span { margin-inline-start:.2rem; color:var(--text-color-secondary) }
    .resultado { margin:.55rem 0 0; font-size:.8rem; color:var(--text-color-secondary) }
    .sem-resultados { display:flex; align-items:center; justify-content:space-between; gap:.5rem; flex-wrap:wrap; padding:.7rem;
      border:1px dashed var(--surface-border); border-radius:.5rem; font-size:.86rem }
    .visualmente-oculto { position:absolute; width:1px; height:1px; clip-path:inset(50%); overflow:hidden; white-space:nowrap }
    .grupos { display:grid; gap:.65rem; margin-top:.75rem }
    .grupo { min-width:0; border:1px solid var(--surface-border); border-radius:10px; overflow:hidden }
    .grupo > summary { display:grid; grid-template-columns:auto auto minmax(0,1fr) auto; align-items:center; gap:.6rem; min-height:44px; padding:.55rem .7rem; background:var(--surface-ground); cursor:pointer; list-style:none }
    .grupo > summary::-webkit-details-marker { display:none }
    .seta,.categoria-icone { color:var(--primary-color) }
    .grupo[open] > summary .seta { transform:rotate(90deg) }
    .quantidade { font-size:.75rem; font-weight:650; white-space:nowrap; padding:.2rem .5rem; border-radius:1rem; border:1px solid var(--surface-border); background:var(--surface-card) }
    .resumo-grupo { display:grid; gap:.15rem; min-width:0 }
    .total-grupo { font-size:.76rem; color:var(--text-color-secondary); font-variant-numeric:tabular-nums }
    .progresso-grupo { grid-column:1 / -1; height:.3rem }
    .itens { list-style:none; margin:0; padding:0 }
    .itens li { padding:.25rem .5rem; border-top:1px solid var(--surface-border); min-width:0 }
    .linha { display:grid; grid-template-columns:40px minmax(0,1fr); align-items:start; gap:.15rem; min-height:44px; border-radius:.45rem }
    .linha.editavel { cursor:pointer }
    .linha.editavel:hover { background:var(--surface-hover) }
    .alvo { display:grid; place-items:center; width:40px; height:40px }
    .alvo input { appearance:none; display:grid; place-items:center; margin:0; width:24px; height:24px; border:2px solid var(--text-color-secondary); border-radius:.35rem; background:var(--surface-card); color:var(--primary-color-text,#fff); cursor:inherit }
    .alvo input:checked { border-color:var(--primary-color); background:var(--primary-color) }
    .alvo input:checked::after { content:''; width:.45rem; height:.75rem; border:solid currentColor; border-width:0 2px 2px 0; transform:translateY(-1px) rotate(45deg) }
    .alvo input:disabled { opacity:.68 }
    .texto { min-width:0; padding:.55rem .35rem .25rem 0 }
    .truncado { display:block; overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
    .texto small { display:block; font-size:.8rem; color:var(--text-color-secondary); margin-top:.15rem }
    .tipo-item { display:inline-flex; align-items:center; gap:.3rem; margin-top:.25rem; padding:.12rem .4rem;
      border-radius:.3rem; font-size:.7rem; font-weight:650; color:#225697; background:#e9f2ff }
    .tipo-item[data-tipo='BOLETIM'] { color:#195d54; background:#e3f5ef }
    .tipo-item[data-tipo='DIRETRIZ'] { color:#624289; background:#f1eafa }
    .tipo-item i { font-size:inherit }
    .descricao { margin:0 0 .35rem calc(40px + .15rem); font-size:.8rem }
    .descricao summary { color:var(--primary-color); cursor:pointer; width:fit-content; padding:.2rem .15rem }
    .descricao p { margin:.3rem .35rem .55rem 0; padding:.55rem; background:var(--surface-ground); white-space:pre-wrap; overflow-wrap:anywhere; border-radius:.4rem }
    summary:focus-visible,input:focus-visible,button:focus-visible,select:focus-visible { outline:2px solid var(--primary-color); outline-offset:-2px }
    @media (forced-colors:active) { progress,.alvo input { appearance:auto } .alvo input::after { display:none } }
    @media (max-width:420px) { .grupo > summary { gap:.35rem; font-size:.84rem } .categoria-icone { display:none } .grupo > summary { grid-template-columns:auto minmax(0,1fr) auto } }
  `]
})
export class OsChecklistInspecaoComponent {
  @Input() modo: 'previa' | 'consulta' | 'execucao' = 'previa';
  @Input() editavel = false;
  @Output() readonly marcado = new EventEmitter<{ id: string; concluido: boolean }>();

  total = 0;
  concluidos = 0;
  percentual = 0;
  faixaGeral = faixaProgresso(0, 0);
  grupos: GrupoChecklist[] = [];
  gruposVisiveis: GrupoChecklist[] = [];
  busca = '';
  categoria: CategoriaChecklist = 'todas';
  filtro: FiltroChecklist = 'todos';
  quantidadeVisivel = 0;
  readonly filtros: { id: FiltroChecklist; nome: string }[] = [
    { id: 'todos', nome: 'Todos' },
    { id: 'pendentes', nome: 'Pendentes' },
    { id: 'concluidos', nome: 'Concluídos' }
  ];

  get filtrandoTexto() { return !!this.busca.trim() || this.categoria !== 'todas'; }
  get filtrando() { return this.filtrandoTexto || this.filtro !== 'todos'; }

  @Input() set itens(itens: readonly ItemChecklistVisivel[] | null | undefined) {
    const lista = itens ?? [];
    this.total = lista.length;
    this.concluidos = lista.filter(item => !!item.concluidoEm).length;
    this.percentual = this.total ? Math.floor(this.concluidos * 100 / this.total) : 0;
    this.faixaGeral = faixaProgresso(this.concluidos, this.total);

    const porCategoria = new Map<ItemObrigatorio['categoria'], LinhaChecklist[]>();
    for (const item of lista) {
      const linhas = porCategoria.get(item.categoria) ?? [];
      linhas.push(detalharItemChecklist(item));
      porCategoria.set(item.categoria, linhas);
    }
    this.grupos = categoriasInspecao.flatMap(categoria => {
      const linhas = porCategoria.get(categoria.id);
      if (!linhas?.length) return [];
      const concluidos = linhas.filter(linha => !!linha.item.concluidoEm).length;
      return [{
        ...categoria, icone: icones[categoria.id], tipo: tiposCurtos[categoria.id],
        linhas, total: linhas.length, concluidos, faixa: faixaProgresso(concluidos, linhas.length)
      }];
    });
    if (this.categoria !== 'todas' && !this.grupos.some(grupo => grupo.id === this.categoria)) this.categoria = 'todas';
    this.atualizarGrupos();
  }

  atualizarGrupos() {
    const busca = normalizar(this.busca);
    this.gruposVisiveis = this.grupos.flatMap(grupo => {
      if (this.categoria !== 'todas' && grupo.id !== this.categoria) return [];
      const linhas = grupo.linhas.filter(({ item }) => {
        const concluido = !!item.concluidoEm;
        return (this.filtro === 'todos' || concluido === (this.filtro === 'concluidos')) &&
          (!busca || normalizar(item.descricao).includes(busca));
      });
      return linhas.length ? [{ ...grupo, linhas }] : [];
    });
    this.quantidadeVisivel = this.gruposVisiveis.reduce((total, grupo) => total + grupo.linhas.length, 0);
  }

  limparFiltros() {
    this.busca = '';
    this.categoria = 'todas';
    this.filtro = 'todos';
    this.atualizarGrupos();
  }

  identificarGrupo(_indice: number, grupo: { id: string }) { return grupo.id; }
  identificarLinha(indice: number, linha: LinhaChecklist) { return linha.item.id ?? indice; }

  alterar(item: ItemChecklistVisivel, event: Event) {
    const input = event.target as HTMLInputElement;
    const concluido = input.checked;
    input.checked = !!item.concluidoEm;
    if (this.modo === 'execucao' && this.editavel && item.id) this.marcado.emit({ id: item.id, concluido });
  }
}

interface LinhaChecklist {
  item: ItemChecklistVisivel;
  referencia?: string;
  resumo?: string;
  detalhe: boolean;
}

interface GrupoChecklist {
  id: ItemObrigatorio['categoria'];
  nome: string;
  icone: string;
  tipo: string;
  faixa: ReturnType<typeof faixaProgresso>;
  linhas: LinhaChecklist[];
  total: number;
  concluidos: number;
}

export function detalharItemChecklist(item: ItemChecklistVisivel): LinhaChecklist {
  const descricao = item.descricao.trim();
  const partes = descricao.match(/^((?:S\.?B\.?|B\.?S\.?|AD|DA)[ -]?[A-Z0-9]+(?:[./-][A-Z0-9]+)*)(?:[ \t]+[-–—:][ \t]*|:[ \t]*|\r?\n)[ \t]*(\S[\s\S]*)$/i);
  const referencia = partes?.[1];
  const resumo = partes?.[2];
  return { item, referencia, resumo, detalhe: descricao.length > 32 || /\r?\n/.test(descricao) };
}
