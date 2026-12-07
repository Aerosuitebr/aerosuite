import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { categoriasInspecao, ItemObrigatorio, ItemChecklistInspecao } from '../core/tipos-servico.service';

export type ItemChecklistVisivel = ItemObrigatorio & Partial<ItemChecklistInspecao>;

const icones = { INSPECAO: 'pi-wrench', BOLETIM: 'pi-file', DIRETRIZ: 'pi-shield' };

@Component({
  selector: 'app-os-checklist-inspecao',
  standalone: true,
  imports: [CommonModule],
  template: `
    <section class="checklist" *ngIf="total" [attr.aria-label]="modo === 'execucao' ? 'Checklist de execução' : 'Checklist do serviço'">
      <header class="cabecalho">
        <h4>Checklist obrigatório</h4>
        <span class="obrigatorio"><i class="pi pi-lock" aria-hidden="true"></i> Obrigatório para concluir a OS</span>
      </header>

      <div class="progresso">
        <div class="progresso-texto" aria-live="polite" aria-atomic="true">
          <strong>{{ concluidos }} de {{ total }} {{ total === 1 ? 'item concluído' : 'itens concluídos' }}</strong>
          <span>{{ percentual }}%</span>
        </div>
        <progress aria-label="Progresso do checklist" [value]="concluidos" [max]="total"></progress>
      </div>

      <p class="contexto" *ngIf="modo !== 'execucao'">
        <i class="pi pi-info-circle" aria-hidden="true"></i>
        {{ modo === 'previa'
          ? 'Após salvar, este checklist aparecerá para os técnicos durante a execução da OS.'
          : 'Acompanhe ou marque os itens na seção de execução da OS.' }}
      </p>

      <div class="grupos">
        <details class="grupo" *ngFor="let grupo of grupos; first as primeiro; trackBy: identificarGrupo" [open]="primeiro">
          <summary>
            <i class="pi pi-chevron-right seta" aria-hidden="true"></i>
            <i class="pi categoria-icone" [ngClass]="grupo.icone" aria-hidden="true"></i>
            <strong>{{ grupo.nome }}</strong>
            <span class="quantidade">{{ grupo.linhas.length }} {{ grupo.linhas.length === 1 ? 'item' : 'itens' }}</span>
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
    .progresso { margin-top:.85rem; padding:.75rem; border-radius:9px; background:color-mix(in srgb,var(--primary-color) 8%,var(--surface-card)) }
    .progresso-texto { font-size:.86rem; margin-bottom:.35rem }
    progress { display:block; width:100%; height:.65rem; accent-color:var(--primary-color) }
    .contexto { display:flex; align-items:baseline; gap:.5rem; margin:.75rem 0; padding:.55rem .7rem; border-inline-start:3px solid var(--primary-color); font-size:.88rem; color:var(--text-color-secondary) }
    .grupos { display:grid; gap:.65rem; margin-top:.75rem }
    .grupo { min-width:0; border:1px solid var(--surface-border); border-radius:10px; overflow:hidden }
    .grupo > summary { display:grid; grid-template-columns:auto auto minmax(0,1fr) auto; align-items:center; gap:.6rem; min-height:44px; padding:.55rem .7rem; background:var(--surface-ground); cursor:pointer; list-style:none }
    .grupo > summary::-webkit-details-marker { display:none }
    .seta,.categoria-icone { color:var(--primary-color) }
    .grupo[open] > summary .seta { transform:rotate(90deg) }
    .quantidade { font-size:.75rem; font-weight:650; white-space:nowrap; padding:.2rem .5rem; border-radius:1rem; border:1px solid var(--surface-border); background:var(--surface-card) }
    .itens { list-style:none; margin:0; padding:0 }
    .itens li { padding:.25rem .5rem; border-top:1px solid var(--surface-border); min-width:0 }
    .linha { display:flex; align-items:center; gap:.4rem; min-height:44px; border-radius:.45rem }
    .linha.editavel { cursor:pointer }
    .linha.editavel:hover { background:var(--surface-hover) }
    .alvo { display:grid; place-items:center; width:44px; height:44px; flex:0 0 44px }
    .alvo input { appearance:none; display:grid; place-items:center; margin:0; width:24px; height:24px; border:2px solid var(--text-color-secondary); border-radius:.35rem; background:var(--surface-card); color:var(--primary-color-text,#fff); cursor:inherit }
    .alvo input:checked { border-color:var(--primary-color); background:var(--primary-color) }
    .alvo input:checked::after { content:''; width:.45rem; height:.75rem; border:solid currentColor; border-width:0 2px 2px 0; transform:translateY(-1px) rotate(45deg) }
    .alvo input:disabled { opacity:.68 }
    .texto { min-width:0; flex:1; padding-inline-end:.35rem }
    .truncado { display:block; overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
    .texto small { display:block; font-size:.8rem; color:var(--text-color-secondary); margin-top:.15rem }
    .descricao { margin:0 0 .35rem 3.15rem; font-size:.8rem }
    .descricao summary { color:var(--primary-color); cursor:pointer; width:fit-content; padding:.2rem .15rem }
    .descricao p { margin:.3rem .35rem .55rem 0; padding:.55rem; background:var(--surface-ground); white-space:pre-wrap; overflow-wrap:anywhere; border-radius:.4rem }
    summary:focus-visible,input:focus-visible { outline:2px solid var(--primary-color); outline-offset:-2px }
    @media (forced-colors:active) { .alvo input { appearance:auto } .alvo input::after { display:none } }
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
  grupos: { id: string; nome: string; icone: string; linhas: LinhaChecklist[] }[] = [];

  @Input() set itens(itens: readonly ItemChecklistVisivel[] | null | undefined) {
    const lista = itens ?? [];
    this.total = lista.length;
    this.concluidos = lista.filter(item => !!item.concluidoEm).length;
    this.percentual = this.total ? Math.round(this.concluidos * 100 / this.total) : 0;

    const porCategoria = new Map<ItemObrigatorio['categoria'], LinhaChecklist[]>();
    for (const item of lista) {
      const linhas = porCategoria.get(item.categoria) ?? [];
      linhas.push(detalharItemChecklist(item));
      porCategoria.set(item.categoria, linhas);
    }
    this.grupos = categoriasInspecao.flatMap(categoria => {
      const linhas = porCategoria.get(categoria.id);
      return linhas?.length ? [{ ...categoria, icone: icones[categoria.id], linhas }] : [];
    });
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

export function detalharItemChecklist(item: ItemChecklistVisivel): LinhaChecklist {
  const descricao = item.descricao.trim();
  const partes = descricao.match(/^((?:S\.?B\.?|B\.?S\.?|AD|DA)[ -]?[A-Z0-9]+(?:[./-][A-Z0-9]+)*)(?:[ \t]+[-–—:][ \t]*|:[ \t]*|\r?\n)[ \t]*(\S[\s\S]*)$/i);
  const referencia = partes?.[1];
  const resumo = partes?.[2];
  return { item, referencia, resumo, detalhe: descricao.length > 32 || /\r?\n/.test(descricao) };
}
