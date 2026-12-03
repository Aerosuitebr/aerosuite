import { LIST_ROWS_PER_PAGE_OPTIONS } from '../../core/list-pagination.constants';
import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TableLazyLoadEvent, TableModule } from 'primeng/table';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { InputTextareaModule } from 'primeng/inputtextarea';
import { TagModule } from 'primeng/tag';
import { DropdownModule } from 'primeng/dropdown';
import { ToastModule } from 'primeng/toast';
import { DialogModule } from 'primeng/dialog';
import { TooltipModule } from 'primeng/tooltip';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { ConfirmationService, MessageService } from 'primeng/api';
import {
  EstoqueService,
  KitDebitoGrupoDetalhe,
  MovimentacaoGrupo
} from '../../core/estoque.service';
import { ListDataStatesComponent } from '../../shared/list-data-states/list-data-states.component';
import { TranslatePipe } from '../../core/translate.pipe';
import { AuthService } from '../../auth/auth.service';

@Component({
  selector: 'app-movimentacao-list',
  standalone: true,
  imports: [
    CommonModule, FormsModule, TableModule, ButtonModule, InputTextModule, InputTextareaModule,
    TagModule, DropdownModule, ToastModule, DialogModule, TooltipModule, ConfirmDialogModule, TranslatePipe, ListDataStatesComponent
  ],
  providers: [MessageService, ConfirmationService],
  template: `
    <p-toast></p-toast>
    <p-confirmDialog appendTo="body" [baseZIndex]="14000"></p-confirmDialog>

    <div class="movimentacoes-container estoque-list-page">
      <div class="page-header">
        <div>
          <h1><i class="pi pi-history" aria-hidden="true"></i> {{ 'estoque.movimentacoes.list.title' | translate }}</h1>
          <p>
            Histórico agrupado: débitos de kit FCU aparecem como um registro (PN do FCU) com os produtos no accordion.
            Expanda para ver cada P/N e use “Estornar” quando autorizado.
          </p>
        </div>
      </div>

      <div class="filter-bar">
        <input
          pInputText
          [(ngModel)]="partNumberFilter"
          [placeholder]="'estoque.movimentacoes.list.filterPnPh' | translate"
          class="filter-field filter-pn"
          (keyup.enter)="buscarPrimeiraPagina()" />
        <p-dropdown
          [(ngModel)]="tipoFilter"
          [options]="tipoOptions"
          [placeholder]="'estoque.movimentacoes.list.filterType' | translate"
          [showClear]="true"
          styleClass="filter-dd">
        </p-dropdown>
        <span class="dates">
          <label for="mov-data-ini">{{ 'estoque.movimentacoes.list.filterDateFrom' | translate }}</label>
          <input type="date" id="mov-data-ini" [(ngModel)]="dataInicioFilter" class="date-input" />
          <label for="mov-data-fim">{{ 'estoque.movimentacoes.list.filterDateTo' | translate }}</label>
          <input type="date" id="mov-data-fim" [(ngModel)]="dataFimFilter" class="date-input" />
        </span>
        <button
          pButton
          type="button"
          [label]="'estoque.movimentacoes.list.btnSearch' | translate"
          icon="pi pi-search"
          (click)="buscarPrimeiraPagina()">
        </button>
        <button
          pButton
          type="button"
          class="p-button-text"
          [label]="'estoque.movimentacoes.list.btnClear' | translate"
          icon="pi pi-filter-slash"
          (click)="limparFiltros()">
        </button>
      </div>

      <div class="table-container">
        <app-list-data-states [loading]="loading" [itemCount]="grupos.length" [skeletonRows]="8" [skeletonCols]="8"
          emptyTitleKey="estoque.movimentacoes.list.empty" emptyDescriptionKey="ui.empty.description">
        <p-table
          [value]="grupos"
          dataKey="chaveGrupo"
          [(expandedRowKeys)]="expandedRows"
          [loading]="loading"
          [paginator]="true"
          [rows]="pageSize"
          [totalRecords]="totalElements"
          [lazy]="true"
          [lazyLoadOnInit]="false"
          [first]="pageIndex * pageSize"
          (onLazyLoad)="onLazyLoad($event)"
          [rowsPerPageOptions]="listRowsPerPageOptions"
          styleClass="p-datatable-striped mov-table"
        >
          <ng-template pTemplate="header">
            <tr>
              <th style="width: 3.2rem"></th>
              <th style="width: 160px">Data/Hora</th>
              <th style="width: 120px">Tipo</th>
              <th>PN / Operação</th>
              <th>Detalhe</th>
              <th style="width: 110px">Itens / Qtd</th>
              <th>Usuário</th>
              <th style="width: 110px"></th>
            </tr>
          </ng-template>

          <ng-template pTemplate="body" let-g let-expanded="expanded">
            <tr
              class="mov-row"
              [class.mov-row--kit]="isKit(g)"
              [class.mov-row--open]="expanded"
            >
              <td>
                <button
                  *ngIf="isKit(g)"
                  type="button"
                  pButton
                  [pRowToggler]="g"
                  class="p-button-text p-button-rounded p-button-sm expand-btn"
                  [icon]="expanded ? 'pi pi-chevron-down' : 'pi pi-chevron-right'"
                  [attr.aria-label]="expanded ? 'Recolher' : 'Expandir produtos'"
                ></button>
              </td>
              <td>{{ g.dataMovimentacao | date:'dd/MM/yyyy HH:mm' }}</td>
              <td>
                <p-tag [value]="g.tipoMovimentacao || '—'" [severity]="getTipoSeverity(g.tipoMovimentacao)"></p-tag>
                <span class="kit-chip" *ngIf="isKit(g)">KIT FCU</span>
              </td>
              <td>
                <div class="pn-cell">
                  <strong>{{ tituloPn(g) }}</strong>
                  <small *ngIf="isKit(g)">{{ g.fcuDescricao || g.fcuModelo || ('FCU #' + (g.fcuId || '—')) }}</small>
                  <small *ngIf="!isKit(g) && g.itens?.[0]?.itemCodigoRastreio" class="codigo">{{ g.itens?.[0]?.itemCodigoRastreio }}</small>
                </div>
              </td>
              <td class="motivo-cell">
                <ng-container *ngIf="isKit(g); else motivoUnit">
                  OS BEL-{{ g.osId }}<span *ngIf="g.clienteNome"> · {{ g.clienteNome }}</span>
                </ng-container>
                <ng-template #motivoUnit>{{ g.motivo || '—' }}</ng-template>
              </td>
              <td>
                <span class="agg" *ngIf="isKit(g)">{{ g.quantidadeItens || 0 }} prod. · {{ g.quantidadeTotal || 0 }}</span>
                <span *ngIf="!isKit(g)">{{ g.quantidadeTotal || g.itens?.[0]?.quantidade || 0 }}</span>
              </td>
              <td>{{ g.usuarioNome || '—' }}</td>
              <td class="col-actions">
                <button
                  *ngIf="isKit(g)"
                  pButton
                  type="button"
                  label="Estornar"
                  icon="pi pi-replay"
                  class="p-button-outlined p-button-warning p-button-sm"
                  (click)="abrirEstorno(g); $event.stopPropagation()"
                  [disabled]="!g.movimentacaoAmostraId"
                ></button>
              </td>
            </tr>
          </ng-template>

          <ng-template pTemplate="rowexpansion" let-g>
            <tr class="exp-row">
              <td colspan="8">
                <div class="acc-panel" *ngIf="isKit(g)">
                  <div class="acc-head">
                    <div>
                      <strong>Produtos do kit</strong>
                      <span>Cada linha é uma saída individual da mesma operação (quantidades do BOM).</span>
                    </div>
                    <button
                      pButton
                      type="button"
                      label="Abrir estorno"
                      icon="pi pi-external-link"
                      class="p-button-text p-button-sm"
                      (click)="abrirEstorno(g)"
                    ></button>
                  </div>
                  <div class="acc-table-wrap">
                    <table class="acc-table">
                      <thead>
                        <tr>
                          <th>Part Number</th>
                          <th>Código item</th>
                          <th>Qtd</th>
                          <th>Horário</th>
                          <th>Chave</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr *ngFor="let it of g.itens">
                          <td><strong>{{ it.itemPartNumber || '—' }}</strong></td>
                          <td><span class="codigo">{{ it.itemCodigoRastreio || '—' }}</span></td>
                          <td>{{ it.quantidade }}</td>
                          <td>{{ it.dataMovimentacao | date:'HH:mm:ss' }}</td>
                          <td class="chave">{{ it.chaveIdempotencia || '—' }}</td>
                        </tr>
                        <tr *ngIf="!g.itens?.length">
                          <td colspan="5" class="empty-mini">Nenhum produto neste grupo.</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              </td>
            </tr>
          </ng-template>

          <ng-template pTemplate="emptymessage">
            <tr>
              <td colspan="8" class="empty-state">
                <i class="pi pi-inbox"></i>
                <p>Nenhuma movimentação encontrada</p>
              </td>
            </tr>
          </ng-template>
        </p-table>
        </app-list-data-states>
      </div>
    </div>

    <p-dialog
      [(visible)]="showGrupoModal"
      [modal]="true"
      [draggable]="false"
      [resizable]="false"
      [closable]="true"
      appendTo="body"
      [baseZIndex]="13000"
      [style]="{ width: 'min(920px, 96vw)' }"
      styleClass="kit-estorno-dlg"
      [showHeader]="false"
      (onHide)="fecharGrupoModal()"
    >
      <div class="ke-shell" *ngIf="grupo as g">
        <div class="ke-hero" [class.ke-hero--done]="g.jaEstornadoIntegralmente">
          <div class="ke-hero-top">
            <div class="ke-badge"><i class="pi pi-box"></i> Baixa automática · Kit FCU</div>
            <button type="button" class="ke-close" (click)="fecharGrupoModal()" aria-label="Fechar">
              <i class="pi pi-times"></i>
            </button>
          </div>
          <h2>{{ tituloGrupoModal(g) }}</h2>
          <p class="ke-msg">{{ g.mensagem || 'Detalhe do débito agrupado por OS.' }}</p>
          <div class="ke-meta">
            <div class="ke-meta-card">
              <span class="k">OS</span>
              <strong>BEL-{{ g.osId }}</strong>
              <small *ngIf="g.clienteNome">{{ g.clienteNome }}</small>
            </div>
            <div class="ke-meta-card ke-meta-card--accent">
              <span class="k">Produto aeronáutico</span>
              <strong>{{ g.fcuPn || '—' }}</strong>
              <small>{{ g.fcuDescricao || ('FCU #' + (g.fcuId || '—')) }}</small>
            </div>
            <div class="ke-meta-card">
              <span class="k">Débito original</span>
              <strong>{{ g.dataDebito | date:'dd/MM/yyyy HH:mm:ss' }}</strong>
              <small>{{ g.usuarioDebitoNome || '—' }}</small>
            </div>
          </div>
        </div>

        <div class="ke-kpis">
          <div class="ke-kpi"><span class="v">{{ g.quantidadeItens || 0 }}</span><span class="l">Linhas</span></div>
          <div class="ke-kpi"><span class="v">{{ g.quantidadeTotal || 0 }}</span><span class="l">Qtd total</span></div>
          <div class="ke-kpi"><span class="v">{{ g.quantidadeItensPendentesEstorno || 0 }}</span><span class="l">Pend. estorno</span></div>
          <div class="ke-kpi"><span class="v">{{ g.quantidadeItensJaEstornados || 0 }}</span><span class="l">Já estornadas</span></div>
        </div>

        <div class="ke-hint" *ngIf="(g.quantidadeItens || 0) > 1">
          <i class="pi pi-info-circle"></i>
          Vários lançamentos no mesmo horário com quantidades diferentes são esperados:
          cada produto do kit gera uma saída própria (BOM do FCU).
        </div>

        <div class="ke-list-wrap" *ngIf="g.itens?.length; else semItens">
          <div class="ke-list-head">
            <span>Produtos movimentados</span>
            <span>{{ g.itens?.length }} item(ns)</span>
          </div>
          <div class="ke-list">
            <div class="ke-item" *ngFor="let it of g.itens" [class.ke-item--done]="it.jaEstornado">
              <div class="ke-item-main">
                <strong>{{ it.partNumber || '—' }}</strong>
                <span class="name">{{ it.produtoNome || 'Produto' }}</span>
                <span class="code" *ngIf="it.itemCodigoRastreio">{{ it.itemCodigoRastreio }}</span>
              </div>
              <div class="ke-item-side">
                <span class="qtd">{{ it.quantidade }}</span>
                <p-tag [value]="it.jaEstornado ? 'Estornado' : 'Debitado'" [severity]="it.jaEstornado ? 'success' : 'danger'"></p-tag>
              </div>
            </div>
          </div>
        </div>
        <ng-template #semItens><div class="ke-empty">Nenhum produto neste grupo.</div></ng-template>

        <div class="ke-estorno" *ngIf="podeEstornarUi && g.podeEstornar">
          <div class="ke-estorno-head">
            <i class="pi pi-replay"></i>
            <div>
              <strong>Reverter operação</strong>
              <p>Devolve as quantidades ao estoque e registra auditoria completa.</p>
            </div>
          </div>
          <label for="motivoEstorno">Motivo do estorno (obrigatório)</label>
          <textarea id="motivoEstorno" pInputTextarea [(ngModel)]="motivoEstorno" rows="3" maxlength="1000"
            placeholder="Ex.: Kit debitado indevidamente — FCU duplicado."></textarea>
          <div class="ke-estorno-actions">
            <button pButton type="button" label="Cancelar" class="p-button-text" (click)="fecharGrupoModal()" [disabled]="estornando"></button>
            <button pButton type="button" label="Estornar e devolver ao estoque" icon="pi pi-replay"
              class="p-button-warning" [loading]="estornando" [disabled]="estornando || !motivoEstornoValido"
              (click)="confirmarEstorno()"></button>
          </div>
        </div>

        <div class="ke-locked" *ngIf="!podeEstornarUi && g.podeEstornar">
          <i class="pi pi-lock"></i>
          Estorno liberado apenas para Suprimento, Administrador ou Diretor.
        </div>
        <div class="ke-footer" *ngIf="!g.podeEstornar || !podeEstornarUi">
          <button pButton type="button" label="Fechar" class="p-button-outlined" (click)="fecharGrupoModal()"></button>
        </div>
      </div>
      <div class="ke-loading" *ngIf="loadingGrupo && !grupo">
        <i class="pi pi-spin pi-spinner"></i><span>Carregando grupo do kit…</span>
      </div>
    </p-dialog>
  `,
  styles: [`
    .movimentacoes-container { width: 100%; }
    .page-header h1 { display: flex; align-items: center; gap: 12px; font-size: 24px; color: #1e293b; margin: 0 0 8px; }
    .page-header h1 i { color: #f59e0b; }
    .page-header p { color: #64748b; margin: 0 0 24px; max-width: 820px; line-height: 1.45; }
    .filter-bar { margin-bottom: 20px; }
    .filter-field { min-width: 220px; }
    .dates { display: inline-flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .dates label { font-size: 12px; color: #64748b; }
    .date-input { padding: 8px 10px; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 14px; }
    .codigo { font-family: ui-monospace, monospace; font-size: 12px; color: #0ea5e9; }
    .motivo-cell { max-width: 280px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .empty-state { text-align: center; padding: 48px; color: #64748b; }
    .empty-state i { font-size: 48px; display: block; margin-bottom: 16px; }
    .pn-cell { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
    .pn-cell strong { color: #0f172a; }
    .pn-cell small { color: #64748b; font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .agg { font-weight: 700; color: #334155; white-space: nowrap; }
    .kit-chip {
      display: inline-block; margin-left: 6px; padding: 1px 6px; border-radius: 999px;
      font-size: 10px; font-weight: 700; letter-spacing: .04em; color: #92400e; background: #fef3c7; vertical-align: middle;
    }
    .col-actions { text-align: right; }
    .expand-btn { width: 2rem; height: 2rem; }

    :host ::ng-deep .mov-table .mov-row--kit td:nth-child(2) { box-shadow: inset 3px 0 0 #f59e0b; }
    :host ::ng-deep .mov-table .mov-row--open { background: #fffbeb !important; }
    :host ::ng-deep .mov-table .exp-row > td { background: #f8fafc; padding: 0; border-bottom: 1px solid #e2e8f0; }

    .acc-panel { padding: 14px 16px 16px 48px; }
    .acc-head {
      display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 12px; flex-wrap: wrap;
    }
    .acc-head strong { display: block; color: #0f172a; }
    .acc-head span { display: block; color: #64748b; font-size: 12px; margin-top: 2px; max-width: 56ch; }
    .acc-table-wrap {
      background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; overflow: auto; max-height: 320px;
    }
    .acc-table { width: 100%; border-collapse: collapse; font-size: 13px; }
    .acc-table th {
      text-align: left; padding: 10px 12px; background: #f1f5f9; color: #475569;
      font-size: 11px; text-transform: uppercase; letter-spacing: .04em; position: sticky; top: 0;
    }
    .acc-table td { padding: 10px 12px; border-top: 1px solid #f1f5f9; vertical-align: middle; }
    .acc-table .chave { font-family: ui-monospace, monospace; font-size: 11px; color: #64748b; max-width: 220px; overflow: hidden; text-overflow: ellipsis; }
    .empty-mini { text-align: center; color: #94a3b8; padding: 20px !important; }

    :host ::ng-deep .kit-estorno-dlg .p-dialog-content { padding: 0; border-radius: 16px; overflow: hidden; }
    .ke-shell { background: linear-gradient(180deg, #0f172a 0%, #1e293b 42%, #f8fafc 42%); color: #0f172a; }
    .ke-hero { padding: 22px 22px 18px; color: #f8fafc; }
    .ke-hero-top { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
    .ke-badge { display: inline-flex; align-items: center; gap: 8px; font-size: 12px; font-weight: 600; color: #fde68a; }
    .ke-close { border: 0; background: rgba(255,255,255,.08); color: #e2e8f0; width: 36px; height: 36px; border-radius: 10px; cursor: pointer; }
    .ke-hero h2 { margin: 14px 0 8px; font-size: clamp(1.15rem, 2.5vw, 1.45rem); font-weight: 700; }
    .ke-msg { margin: 0; color: #cbd5e1; font-size: 14px; line-height: 1.5; max-width: 62ch; }
    .ke-meta { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; margin-top: 18px; }
    .ke-meta-card { background: rgba(15,23,42,.35); border: 1px solid rgba(148,163,184,.25); border-radius: 12px; padding: 12px 14px; display: flex; flex-direction: column; gap: 4px; min-width: 0; }
    .ke-meta-card--accent { background: linear-gradient(145deg, rgba(245,158,11,.18), rgba(15,23,42,.4)); border-color: rgba(245,158,11,.35); }
    .ke-meta-card .k { font-size: 11px; text-transform: uppercase; letter-spacing: .06em; color: #94a3b8; }
    .ke-meta-card strong { font-size: 15px; color: #fff; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .ke-meta-card small { color: #cbd5e1; font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .ke-kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; padding: 0 18px; margin-top: -6px; }
    .ke-kpi { background: #fff; border-radius: 14px; box-shadow: 0 10px 30px rgba(15,23,42,.12); padding: 14px 12px; text-align: center; }
    .ke-kpi .v { display: block; font-size: 1.35rem; font-weight: 800; color: #0f172a; }
    .ke-kpi .l { font-size: 11px; color: #64748b; text-transform: uppercase; letter-spacing: .04em; }
    .ke-hint { margin: 16px 18px 0; padding: 12px 14px; border-radius: 12px; background: #fff7ed; border: 1px solid #fed7aa; color: #9a3412; font-size: 13px; line-height: 1.45; display: flex; gap: 10px; }
    .ke-list-wrap { margin: 16px 18px 0; background: #fff; border-radius: 14px; border: 1px solid #e2e8f0; overflow: hidden; }
    .ke-list-head { display: flex; justify-content: space-between; padding: 12px 14px; background: #f8fafc; border-bottom: 1px solid #e2e8f0; font-size: 12px; font-weight: 700; color: #475569; text-transform: uppercase; letter-spacing: .04em; }
    .ke-list { max-height: min(42vh, 360px); overflow: auto; }
    .ke-item { display: flex; justify-content: space-between; gap: 12px; align-items: center; padding: 12px 14px; border-bottom: 1px solid #f1f5f9; }
    .ke-item--done { background: #f0fdf4; }
    .ke-item-main { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
    .ke-item-main strong { font-size: 14px; }
    .ke-item-main .name { font-size: 12px; color: #64748b; }
    .ke-item-main .code { font-family: ui-monospace, monospace; font-size: 11px; color: #0ea5e9; }
    .ke-item-side { display: flex; align-items: center; gap: 10px; }
    .ke-item-side .qtd { font-weight: 800; font-size: 15px; }
    .ke-empty { margin: 18px; text-align: center; color: #64748b; padding: 28px; background: #fff; border-radius: 12px; }
    .ke-estorno { margin: 16px 18px 18px; padding: 16px; border-radius: 14px; background: #fff; border: 1px solid #fde68a; }
    .ke-estorno-head { display: flex; gap: 12px; margin-bottom: 12px; }
    .ke-estorno-head i { color: #d97706; font-size: 1.25rem; }
    .ke-estorno-head p { margin: 4px 0 0; color: #78716c; font-size: 13px; }
    .ke-estorno label { display: block; font-size: 12px; font-weight: 600; color: #57534e; margin-bottom: 6px; }
    .ke-estorno textarea { width: 100%; border-radius: 10px; }
    .ke-estorno-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 12px; flex-wrap: wrap; }
    .ke-locked, .ke-footer { margin: 0 18px 18px; padding: 14px 16px; border-radius: 12px; background: #fff; border: 1px solid #e2e8f0; color: #64748b; display: flex; align-items: center; gap: 10px; }
    .ke-footer { justify-content: flex-end; }
    .ke-loading { display: flex; align-items: center; justify-content: center; gap: 12px; padding: 48px; color: #64748b; background: #fff; }

    @media (max-width: 720px) {
      .ke-meta { grid-template-columns: 1fr; }
      .ke-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); padding: 0 12px; }
      .acc-panel { padding-left: 16px; }
      .dates { width: 100%; }
    }
  `]
})
export class MovimentacaoListComponent implements OnInit {
  readonly listRowsPerPageOptions = LIST_ROWS_PER_PAGE_OPTIONS;

  private buscaSequencia = 0;

  private estoqueService = inject(EstoqueService);
  private auth = inject(AuthService);
  private messageService = inject(MessageService);
  private confirmation = inject(ConfirmationService);

  grupos: MovimentacaoGrupo[] = [];
  expandedRows: { [key: string]: boolean } = {};
  loading = false;
  pageIndex = 0;
  pageSize = 20;
  totalElements = 0;

  tipoFilter: string | null = null;
  partNumberFilter = '';
  dataInicioFilter = '';
  dataFimFilter = '';

  showGrupoModal = false;
  loadingGrupo = false;
  grupo: KitDebitoGrupoDetalhe | null = null;
  motivoEstorno = '';
  estornando = false;

  tipoOptions = [
    { label: 'Entrada', value: 'ENTRADA' },
    { label: 'Saída', value: 'SAIDA' },
    { label: 'Transferência', value: 'TRANSFERENCIA' },
    { label: 'Ajuste', value: 'AJUSTE' },
    { label: 'Devolução', value: 'DEVOLUCAO' },
    { label: 'Descarte', value: 'DESCARTE' }
  ];

  get podeEstornarUi(): boolean {
    return this.auth.podeControlarDebitoEstoqueOs();
  }

  get motivoEstornoValido(): boolean {
    return (this.motivoEstorno || '').trim().length >= 8;
  }

  isKit(g: MovimentacaoGrupo | null | undefined): boolean {
    return g?.tipoGrupo === 'KIT_FCU';
  }

  tituloPn(g: MovimentacaoGrupo): string {
    if (this.isKit(g)) {
      return g.fcuPn || `Kit FCU OS ${g.osId || '—'}`;
    }
    return g.itens?.[0]?.itemPartNumber || g.fcuPn || '—';
  }

  abrirEstorno(g: MovimentacaoGrupo): void {
    if (!g.movimentacaoAmostraId) {
      return;
    }
    this.showGrupoModal = true;
    this.loadingGrupo = true;
    this.grupo = null;
    this.motivoEstorno = '';
    this.estoqueService.obterGrupoDebitoKit(g.movimentacaoAmostraId).subscribe({
      next: (det) => {
        this.grupo = det;
        this.loadingGrupo = false;
      },
      error: (err) => {
        this.loadingGrupo = false;
        this.showGrupoModal = false;
        this.messageService.add({
          severity: 'warn',
          summary: 'Estorno',
          detail: err?.error?.message || 'Não foi possível carregar o grupo do kit.',
          life: 7000
        });
      }
    });
  }

  fecharGrupoModal(): void {
    this.showGrupoModal = false;
    this.grupo = null;
    this.motivoEstorno = '';
    this.estornando = false;
  }

  tituloGrupoModal(g: KitDebitoGrupoDetalhe): string {
    if (g.jaEstornadoIntegralmente) return 'Kit já estornado integralmente';
    if ((g.quantidadeItensJaEstornados || 0) > 0) return 'Débito de kit com estorno parcial';
    return 'Débito de kit FCU';
  }

  confirmarEstorno(): void {
    if (!this.grupo?.osId || !this.motivoEstornoValido || this.estornando) {
      return;
    }
    const osId = this.grupo.osId;
    const pend = this.grupo.quantidadeItensPendentesEstorno || 0;
    this.confirmation.confirm({
      header: 'Confirmar estorno do kit',
      message:
        `Serão devolvidos ao estoque ${pend} produto(s) debitados na OS ${osId}.\n\n` +
        'A operação gera movimentações de DEVOLUÇÃO e fica registrada na auditoria.\n\nDeseja continuar?',
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Sim, estornar',
      rejectLabel: 'Cancelar',
      acceptButtonStyleClass: 'p-button-warning',
      rejectButtonStyleClass: 'p-button-text',
      accept: () => this.executarEstorno(osId)
    });
  }

  private executarEstorno(osId: number): void {
    this.estornando = true;
    this.estoqueService.estornarDebitoKitOs(osId, this.motivoEstorno.trim()).subscribe({
      next: (r) => {
        this.estornando = false;
        if (r?.sucesso) {
          this.messageService.add({
            severity: 'success',
            summary: 'Estorno concluído',
            detail: r.mensagem || 'Produtos devolvidos ao estoque.',
            life: 7000
          });
          this.fecharGrupoModal();
          this.buscar(this.pageIndex, this.pageSize);
        } else {
          this.messageService.add({
            severity: 'warn',
            summary: 'Estorno não efetuado',
            detail: r?.mensagem || 'Nenhuma linha foi revertida.',
            life: 7000
          });
        }
      },
      error: (err) => {
        this.estornando = false;
        this.messageService.add({
          severity: 'error',
          summary: 'Estorno',
          detail: err?.error?.message || 'Falha ao estornar o kit.',
          life: 8000
        });
      }
    });
  }

  ngOnInit(): void {
    this.buscarPrimeiraPagina();
  }

  buscarPrimeiraPagina(): void {
    this.pageIndex = 0;
    this.expandedRows = {};
    this.buscar(0, this.pageSize);
  }

  limparFiltros() {
    this.tipoFilter = null;
    this.partNumberFilter = '';
    this.dataInicioFilter = '';
    this.dataFimFilter = '';
    this.buscarPrimeiraPagina();
  }

  onLazyLoad(event: TableLazyLoadEvent) {
    const first = event.first ?? 0;
    const rows = event.rows ?? this.pageSize;
    this.pageSize = rows;
    this.pageIndex = rows > 0 ? Math.floor(first / rows) : 0;
    this.buscar(this.pageIndex, rows);
  }

  private buscar(page: number, size: number) {
    const sequencia = ++this.buscaSequencia;
    this.loading = true;
    this.estoqueService.listarMovimentacoesAgrupadas({
      page,
      size,
      tipo: this.tipoFilter || undefined,
      partNumber: this.partNumberFilter.trim() || undefined,
      dataInicio: this.dataInicioFilter || undefined,
      dataFim: this.dataFimFilter || undefined
    }).subscribe({
      next: (result) => {
        if (sequencia !== this.buscaSequencia) return;
        this.grupos = result.content ?? [];
        this.totalElements = result.totalElements ?? this.grupos.length;
        this.loading = false;
      },
      error: () => {
        if (sequencia !== this.buscaSequencia) return;
        this.loading = false;
        this.messageService.add({
          severity: 'error',
          summary: 'Movimentações',
          detail: 'Falha ao carregar listagem agrupada.',
          life: 6000
        });
      }
    });
  }

  getTipoSeverity(tipo?: string): 'success' | 'info' | 'warning' | 'danger' | 'secondary' {
    const severities: { [key: string]: 'success' | 'info' | 'warning' | 'danger' | 'secondary' } = {
      ENTRADA: 'success', SAIDA: 'danger', TRANSFERENCIA: 'info',
      AJUSTE: 'warning', DEVOLUCAO: 'info', DESCARTE: 'danger'
    };
    return severities[tipo || ''] || 'secondary';
  }
}
