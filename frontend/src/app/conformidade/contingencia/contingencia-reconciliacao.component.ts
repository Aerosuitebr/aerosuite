import { DEFAULT_LIST_PAGE_SIZE } from '../../core/list-pagination.constants';
import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TableModule } from 'primeng/table';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { InputTextareaModule } from 'primeng/inputtextarea';
import { DropdownModule } from 'primeng/dropdown';
import { DialogModule } from 'primeng/dialog';
import { ToastModule } from 'primeng/toast';
import { TagModule } from 'primeng/tag';
import { CheckboxModule } from 'primeng/checkbox';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { ConfirmationService, MessageService } from 'primeng/api';
import {
  ConformidadeChecklistItem,
  ConformidadeContingencia,
  ConformidadeSgqService
} from '../../core/conformidade-sgq.service';
import { TranslationService } from '../../core/translation.service';
import { destructiveDeleteConfirm } from '../../core/confirm-dialog.util';
import { TranslatePipe } from '../../core/translate.pipe';
import { PageHeroComponent } from '../../shared/page-hero/page-hero.component';
import { ListTableScrollDirective } from '../../shared/list-table-scroll/list-table-scroll.directive';
import { ListDataStatesComponent } from '../../shared/list-data-states/list-data-states.component';

@Component({
  selector: 'app-contingencia-reconciliacao',
  standalone: true,
  imports: [
    ListTableScrollDirective,
    CommonModule,
    FormsModule,
    TableModule,
    ButtonModule,
    InputTextModule,
    InputTextareaModule,
    DropdownModule,
    DialogModule,
    ToastModule,
    TagModule,
    CheckboxModule,
    ConfirmDialogModule,
    TranslatePipe,
    PageHeroComponent,
    ListDataStatesComponent
  ],
  providers: [MessageService],
  template: `
    <p-toast></p-toast>
    <p-confirmDialog></p-confirmDialog>
    <div class="as-page page conformidade-module">
      <app-page-hero
        variant="navy"
        titleKey="conformidade.contingencia.title"
        subtitleKey="conformidade.contingencia.subtitle"
        titleIcon="pi-sync"
        [hasActions]="true">
        <div actions>
          <button pButton icon="pi pi-plus" [label]="'conformidade.contingencia.btn.novo' | translate" (click)="abrirNovo()"></button>
        </div>
      </app-page-hero>
      <div class="filter-bar">
        <span class="p-input-icon-left">
          <i class="pi pi-search"></i>
          <input
            pInputText
            [(ngModel)]="search"
            (keyup.enter)="buscar()"
            [attr.aria-label]="'common.list.tooltip.search' | translate" />
        </span>
        <p-dropdown
          [(ngModel)]="filtroStatus"
          [options]="statusOptions"
          optionLabel="label"
          optionValue="value"
          [showClear]="true"
          [placeholder]="'conformidade.contingencia.field.status' | translate"
          [attr.aria-label]="'conformidade.contingencia.field.status' | translate"
          (onChange)="buscar()"></p-dropdown>
        <button
          pButton
          type="button"
          icon="pi pi-search"
          [attr.aria-label]="'common.list.tooltip.search' | translate"
          (click)="buscar()"
          [loading]="loading"></button>
      </div>
      <app-list-data-states
        [loading]="loading"
        [itemCount]="itens.length"
        [skeletonRows]="6"
        [skeletonCols]="6"
        emptyTitleKey="conformidade.contingencia.empty"
        emptyDescriptionKey="ui.empty.description">
        <p-table
          appListScroll
          [value]="itens"
          [loading]="loading"
          [paginator]="true"
          [rows]="listPageSize"
          [totalRecords]="total"
          [lazy]="true"
          (onLazyLoad)="carregar($event)">
          <ng-template pTemplate="header">
            <tr>
              <th>{{ 'conformidade.contingencia.col.titulo' | translate }}</th>
              <th>{{ 'conformidade.contingencia.col.periodo' | translate }}</th>
              <th>{{ 'conformidade.contingencia.col.progresso' | translate }}</th>
              <th>{{ 'conformidade.contingencia.proximaEtapa' | translate }}</th>
              <th>{{ 'conformidade.contingencia.col.status' | translate }}</th>
              <th></th>
            </tr>
          </ng-template>
          <ng-template pTemplate="body" let-row>
            <tr>
              <td>{{ row.titulo }}</td>
              <td>{{ periodoLabel(row) }}</td>
              <td>
                <div class="progresso">
                  <span>{{ progresso(row) }}</span>
                  <progress *ngIf="row.checklist?.length" [attr.aria-label]="progresso(row)"
                            [value]="totalConcluidos(row)" [max]="row.checklist.length"></progress>
                </div>
              </td>
              <td class="pendencia">
                <ng-container *ngIf="proximaEtapa(row) as etapa; else semPendencia">{{ checklistLabel(etapa) }}</ng-container>
                <ng-template #semPendencia>
                  {{ (row.checklist?.length ? 'conformidade.contingencia.etapasConcluidas' : 'conformidade.contingencia.semChecklist') | translate }}
                </ng-template>
              </td>
              <td>
                <p-tag [value]="labelStatus(row.status)" [severity]="row.status === 'CONCLUIDA' ? 'success' : 'warning'"></p-tag>
              </td>
              <td>
                <button pButton icon="pi pi-list" class="p-button-text p-button-sm"
                        [label]="'conformidade.contingencia.abrirChecklist' | translate" (click)="abrirEditar(row)"></button>
                <button pButton icon="pi pi-trash" class="p-button-text p-button-sm p-button-danger"
                        [attr.aria-label]="'common.actions.delete' | translate" (click)="confirmarExcluir(row)"></button>
              </td>
            </tr>
          </ng-template>
        </p-table>
      </app-list-data-states>
      <p-dialog
        styleClass="as-hero-dialog conformidade-dialog"
        [(visible)]="showDialog"
        [header]="(editId ? 'conformidade.contingencia.btn.editar' : 'conformidade.contingencia.btn.novo') | translate"
        [modal]="true"
        appendTo="body"
        [style]="{ width: '640px', maxWidth: '96vw', maxHeight: '86dvh' }">
        <p class="dialog-contexto">{{ 'conformidade.contingencia.dialogContexto' | translate }}</p>
        <div class="form-grid">
          <div><label>{{ 'conformidade.contingencia.field.titulo' | translate }} *</label><input pInputText [(ngModel)]="form.titulo" class="w-full" /></div>
          <div class="row-2">
            <div><label>{{ 'conformidade.contingencia.field.osId' | translate }}</label><input pInputText type="number" [(ngModel)]="form.osId" class="w-full" /></div>
            <div><label>{{ 'conformidade.contingencia.field.status' | translate }}</label>
              <p-dropdown [(ngModel)]="form.status" [options]="statusOptions" optionLabel="label" optionValue="value" styleClass="w-full">
                <ng-template pTemplate="selectedItem" let-status>
                  <p-tag [value]="status.label" [severity]="status.value === 'CONCLUIDA' ? 'success' : 'warning'"></p-tag>
                </ng-template>
              </p-dropdown>
            </div>
          </div>
          <div class="row-2">
            <div><label>{{ 'conformidade.contingencia.field.periodoInicio' | translate }}</label><input pInputText type="date" [(ngModel)]="form.periodoInicio" class="w-full" /></div>
            <div><label>{{ 'conformidade.contingencia.field.periodoFim' | translate }}</label><input pInputText type="date" [(ngModel)]="form.periodoFim" class="w-full" /></div>
          </div>
          <div>
            <h4>{{ 'conformidade.contingencia.checklist.title' | translate }}</h4>
            <div class="checklist-progresso" *ngIf="form.checklist?.length">
              <div class="checklist-progresso-texto" aria-live="polite">
                <strong>{{ progresso(form) }}</strong>
                <span>{{ totalConcluidos(form) / (form.checklist?.length || 1) | percent }}</span>
              </div>
              <progress [attr.aria-label]="'conformidade.contingencia.checklist.title' | translate"
                        [value]="totalConcluidos(form)" [max]="form.checklist?.length"></progress>
            </div>
            <p class="proxima-etapa" *ngIf="proximaEtapa(form) as etapa">
              <strong>{{ 'conformidade.contingencia.proximaEtapa' | translate }}</strong>
              {{ checklistLabel(etapa) }}
            </p>
            <div class="check-item" *ngFor="let item of form.checklist" [class.concluido]="item.concluido">
              <p-checkbox [(ngModel)]="item.concluido" [binary]="true" [inputId]="'chk-' + item.id"></p-checkbox>
              <label [for]="'chk-' + item.id">
                <strong>{{ checklistLabel(item) }}</strong>
                <small *ngIf="checklistAjuda(item) as ajuda">{{ ajuda }}</small>
              </label>
            </div>
          </div>
          <div><label for="contingencia-observacoes">{{ 'conformidade.contingencia.field.obs' | translate }}</label><textarea id="contingencia-observacoes" pInputTextarea rows="5" class="w-full" [(ngModel)]="form.observacoes"></textarea></div>
        </div>
        <div class="resumo-conclusao" *ngIf="form.checklist?.length" [class.concluido]="!etapasPendentes" aria-live="polite">
          <i class="pi" [ngClass]="etapasPendentes ? 'pi-list' : 'pi-check-circle'" aria-hidden="true"></i>
          <strong>{{ etapasPendentes ? resumoPendencias : ('conformidade.contingencia.etapasConcluidas' | translate) }}</strong>
        </div>
        <div class="dialog-actions">
          <button pButton class="p-button-text" [label]="'common.actions.cancel' | translate" (click)="showDialog = false"></button>
          <button pButton icon="pi pi-save" [loading]="salvando" [label]="'common.actions.save' | translate" (click)="salvar()"></button>
        </div>
      </p-dialog>
    </div>
  `,
  styles: [
    `.page { padding: 0 8px 2rem; }`,
    `.filter-bar { display: flex; gap: 0.5rem; margin-bottom: 1rem; flex-wrap: wrap; }`,
    `.form-grid { display: grid; gap: 0.75rem; }`,
    `.row-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem; }`,
    `.dialog-contexto { margin:0 0 1rem; color:var(--text-color-secondary); }
      .checklist-progresso { display:grid; gap:.35rem; padding:.65rem .75rem; border-radius:.6rem; background:var(--surface-card); }
      .checklist-progresso-texto { display:flex; justify-content:space-between; gap:.5rem; }
      .checklist-progresso progress { width:100%; height:.6rem; accent-color:var(--primary-color); }
      .check-item { display:flex; align-items:flex-start; gap:.65rem; padding:.7rem; margin:.45rem 0;
        border:1px solid var(--surface-border); border-radius:.6rem; background:var(--surface-card); }
      .check-item label { display:grid; gap:.2rem; flex:1; cursor:pointer; }
      .check-item small { color:var(--text-color-secondary); }
      .resumo-conclusao { display:flex; align-items:center; gap:.5rem; margin-top:1rem; padding:.7rem;
        border-radius:.6rem; background:var(--surface-card); }
      .concluido { border-color:#a7d8b7; background:#f0fdf4; color:#166534; }
      @media (max-width:520px) { .row-2 { grid-template-columns:1fr; } }`,
    `.progresso { display:grid; gap:.25rem; min-width:8rem; }
      .progresso progress { width:100%; max-width:10rem; height:.5rem; accent-color:var(--primary-color); }
      .pendencia { min-width:12rem; max-width:24rem; white-space:normal; }
      .proxima-etapa { display:grid; gap:.2rem; padding:.65rem .75rem; border-inline-start:3px solid var(--primary-color); background:var(--surface-card); }`,
    `.dialog-actions { display: flex; justify-content: flex-end; gap: 0.5rem; margin-top: 1rem; }`
  ]
})
export class ContingenciaReconciliacaoComponent implements OnInit {
  readonly listPageSize = DEFAULT_LIST_PAGE_SIZE;
  private svc = inject(ConformidadeSgqService);
  private i18n = inject(TranslationService);
  private toast = inject(MessageService);
  private confirm = inject(ConfirmationService);

  itens: ConformidadeContingencia[] = [];
  total = 0;
  loading = true;
  search = '';
  filtroStatus: string | null = null;
  showDialog = false;
  editId: number | null = null;
  salvando = false;
  form: Partial<ConformidadeContingencia> = { checklist: [] };

  statusOptions: { label: string; value: string }[] = [];

  ngOnInit(): void {
    this.statusOptions = [
      { value: 'EM_ANDAMENTO', label: this.i18n.translate('conformidade.contingencia.status.EM_ANDAMENTO') },
      { value: 'CONCLUIDA', label: this.i18n.translate('conformidade.contingencia.status.CONCLUIDA') }
    ];
    this.buscar();
  }

  carregar(event?: { first?: number; rows?: number }): void {
    const page = event?.first != null && event?.rows ? Math.floor(event.first / event.rows) : 0;
    const size = event?.rows ?? DEFAULT_LIST_PAGE_SIZE;
    this.loading = true;
    this.svc.contingencia
      .listar({ page, size, q: this.search.trim() || undefined, status: this.filtroStatus || undefined })
      .subscribe({
        next: res => {
          this.itens = res.items ?? [];
          this.total = res.totalElements ?? 0;
          this.loading = false;
        },
        error: () => (this.loading = false)
      });
  }

  buscar(): void {
    this.carregar({ first: 0, rows: DEFAULT_LIST_PAGE_SIZE });
  }

  labelStatus(s?: string): string {
    return s ? this.i18n.translateCatalog('conformidade.contingencia.status', s, s) : '—';
  }

  checklistLabel(item: ConformidadeChecklistItem): string {
    const key = `conformidade.contingencia.step.${item.id}`;
    const t = this.i18n.translate(key);
    return t !== key ? t : item.label || item.id || '';
  }

  checklistAjuda(item: ConformidadeChecklistItem): string {
    const key = `conformidade.contingencia.ajuda.${item.id}`;
    const texto = this.i18n.translate(key);
    return texto === key ? '' : texto;
  }

  get etapasPendentes(): number {
    return (this.form.checklist?.length ?? 0) - this.totalConcluidos(this.form);
  }

  get resumoPendencias(): string {
    const chave = this.etapasPendentes === 1 ? 'pendenciaRestante' : 'pendenciasRestantes';
    return this.i18n.translate(`conformidade.contingencia.${chave}`, { count: String(this.etapasPendentes) });
  }

  periodoLabel(row: ConformidadeContingencia): string {
    if (!row.periodoInicio && !row.periodoFim) return '—';
    const inicio = row.periodoInicio ? this.formatarData(row.periodoInicio) : '…';
    const fim = row.periodoFim ? this.formatarData(row.periodoFim) : '…';
    return inicio === fim ? inicio : `${inicio} — ${fim}`;
  }

  private formatarData(data: string): string {
    const [ano, mes, dia] = data.split('-');
    return ano && mes && dia ? `${dia}/${mes}/${ano}` : data;
  }

  totalConcluidos(row: Partial<ConformidadeContingencia>): number {
    return row.checklist?.filter(item => item.concluido).length ?? 0;
  }

  proximaEtapa(row: Partial<ConformidadeContingencia>): ConformidadeChecklistItem | undefined {
    return row.checklist?.find(item => !item.concluido);
  }

  progresso(row: Partial<ConformidadeContingencia>): string {
    const total = row.checklist?.length ?? 0;
    const done = this.totalConcluidos(row);
    return this.i18n.translate('conformidade.contingencia.progresso', { done: String(done), total: String(total) });
  }

  abrirNovo(): void {
    this.editId = null;
    this.form = { status: 'EM_ANDAMENTO', checklist: [] };
    this.svc.contingencia.checklistPadrao().subscribe(items => {
      this.form.checklist = items.map(i => ({ ...i }));
      this.showDialog = true;
    });
  }

  abrirEditar(row: ConformidadeContingencia): void {
    this.editId = row.id ?? null;
    this.form = {
      ...row,
      checklist: (row.checklist ?? []).map(i => ({ ...i }))
    };
    this.showDialog = true;
  }

  salvar(): void {
    if (!this.form.titulo?.trim()) return;
    this.salvando = true;
    const req = this.editId
      ? this.svc.contingencia.atualizar(this.editId, this.form)
      : this.svc.contingencia.criar(this.form);
    req.subscribe({
      next: () => {
        this.salvando = false;
        this.showDialog = false;
        this.toast.add({ severity: 'success', summary: this.i18n.translate('conformidade.toast.salvo') });
        this.buscar();
      },
      error: err => {
        this.salvando = false;
        this.toast.add({ severity: 'error', summary: this.i18n.translateApiError(err?.error, 'conformidade.err.salvar') });
      }
    });
  }

  confirmarExcluir(row: ConformidadeContingencia): void {
    this.confirm.confirm(
      destructiveDeleteConfirm(this.i18n.translate('conformidade.confirm.excluir'), () => {
        if (!row.id) return;
        this.svc.contingencia.excluir(row.id).subscribe(() => {
          this.toast.add({ severity: 'success', summary: this.i18n.translate('conformidade.toast.excluido') });
          this.buscar();
        });
      })
    );
  }
}
