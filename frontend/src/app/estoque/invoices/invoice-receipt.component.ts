import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, EventEmitter, Input, Output, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { firstValueFrom } from 'rxjs';
import { EstoqueService, Invoice, RecebimentoInvoice, RevisaoRecebimentoInvoice } from '../../core/estoque.service';
import { TranslatePipe } from '../../core/translate.pipe';
import { TranslationService } from '../../core/translation.service';
import { InvoiceReceiptFileError, readInvoiceReceiptFile } from './invoice-receipt-file';

@Component({
  standalone: true,
  selector: 'app-invoice-receipt',
  imports: [CommonModule, FormsModule, ButtonModule, DialogModule, TranslatePipe],
  template: `
    <p-dialog [header]="'estoque.receipt.title' | translate" [visible]="true" [modal]="true" appendTo="body"
              styleClass="invoice-receipt-dialog" [style]="{ width: '68rem', maxWidth: '96vw' }"
              [closable]="!busy" [closeOnEscape]="!busy" [draggable]="false" [resizable]="false"
              (onHide)="closed.emit()">
      <p><strong>Invoice {{ invoice.numeroInvoice }}</strong></p>
      <p>{{ 'estoque.receipt.instructions' | translate }}</p>
      <label for="invoice-receipt-file">{{ 'estoque.receipt.file' | translate }}</label>
      <input id="invoice-receipt-file" type="file" accept=".xml,.xlsx,.xls,.csv" [disabled]="busy || completed > 0"
             (change)="loadFile($event)">
      <p *ngIf="message" role="alert">{{ message }}</p>
      <p *ngIf="completed" role="status">{{ 'estoque.receipt.done' | translate: { count: completed.toString() } }}</p>

      <div *ngIf="pedido" class="receipt-table">
        <table>
          <thead><tr>
            <th scope="col">P/N</th>
            <th scope="col">{{ 'estoque.receipt.line' | translate }}</th>
            <th scope="col">{{ 'estoque.receipt.quantity' | translate }}</th>
            <th scope="col">{{ 'estoque.receipt.pending' | translate }}</th>
            <th scope="col">{{ 'estoque.receipt.serial' | translate }}</th>
            <th scope="col">{{ 'estoque.receipt.location' | translate }}</th>
            <th scope="col">{{ 'estoque.receipt.review' | translate }}</th>
            <th scope="col">{{ 'estoque.receipt.actions' | translate }}</th>
          </tr></thead>
          <tbody><tr *ngFor="let linha of pedido.linhas; index as i">
            <td><input type="text" maxlength="100" [ngModel]="linha.pn"
                       (ngModelChange)="linha.pn = $event; invalidate()" [disabled]="busy || completed > 0"
                       [attr.aria-label]="'P/N ' + (i + 1)"></td>
            <td><input type="number" min="1" max="2147483647" step="1"
                       [ngModel]="linha.linhaInvoice ?? revisao[i]?.linhaInvoice ?? null"
                       (ngModelChange)="linha.linhaInvoice = $event; invalidate()" [disabled]="busy || completed > 0"
                       [attr.aria-label]="('estoque.receipt.line' | translate) + ' ' + (i + 1)"></td>
            <td><input type="number" min="0.001" max="9999999.999" step="0.001" [ngModel]="linha.quantidade"
                       (ngModelChange)="linha.quantidade = $event; invalidate()" [disabled]="busy || completed > 0"
                       [attr.aria-label]="('estoque.receipt.quantity' | translate) + ' ' + (i + 1)"></td>
            <td>{{ revisao[i]?.pendente ?? '—' }}</td>
            <td><input type="text" maxlength="100" [ngModel]="linha.serial"
                       (ngModelChange)="linha.serial = $event; invalidate()" [disabled]="busy || completed > 0"
                       [attr.aria-label]="('estoque.receipt.serial' | translate) + ' ' + (i + 1)"></td>
            <td><input type="text" maxlength="100" [ngModel]="linha.localizacao"
                       (ngModelChange)="linha.localizacao = $event; invalidate()" [disabled]="busy || completed > 0"
                       [attr.aria-label]="('estoque.receipt.location' | translate) + ' ' + (i + 1)"></td>
            <td>
              <ng-container *ngIf="revisao[i] as item">
                <ul *ngIf="item.problemas.length; else ready">
                  <li *ngFor="let problema of item.problemas">{{ ('estoque.receipt.issue.' + problema) | translate }}</li>
                </ul>
                <ng-template #ready>{{ 'estoque.receipt.ready' | translate }}</ng-template>
              </ng-container>
            </td>
            <td><button pButton type="button" icon="pi pi-times" class="p-button-text"
                        [disabled]="busy || completed > 0"
                        [attr.aria-label]="('estoque.receipt.remove' | translate) + ' ' + (i + 1)"
                        (click)="remove(i)"></button></td>
          </tr></tbody>
        </table>
      </div>
      <label class="receipt-confirm" *ngIf="ready && !completed">
        <input type="checkbox" [(ngModel)]="conferido" [disabled]="busy">
        {{ 'estoque.receipt.confirmPhysical' | translate }}
      </label>
      <ng-template pTemplate="footer">
        <button pButton type="button" class="p-button-text" [disabled]="busy"
                [label]="'estoque.receipt.close' | translate" (click)="closed.emit()"></button>
        <button pButton type="button" class="p-button-outlined" [disabled]="!pedido?.linhas.length || busy || completed > 0"
                [label]="'estoque.receipt.review' | translate" (click)="preview()"></button>
        <button pButton type="button" [disabled]="!ready || !conferido || busy || completed > 0" icon="pi pi-check"
                [label]="'estoque.receipt.receive' | translate" (click)="receive()"></button>
      </ng-template>
    </p-dialog>
  `,
  styles: [`
    .receipt-table { margin-top: 1rem; max-height: 46vh; overflow: auto; }
    table { width: 100%; border-collapse: collapse; }
    th, td { padding: .4rem; text-align: left; vertical-align: top; border-bottom: 1px solid var(--surface-border, #d7e0e7); }
    th { position: sticky; top: 0; background: var(--surface-card, #fff); }
    td input { width: 100%; min-width: 5rem; padding: .35rem; }
    ul { margin: 0; padding-left: 1.1rem; min-width: 10rem; }
    #invoice-receipt-file { display: block; margin-top: .4rem; }
    .receipt-confirm { display: flex; gap: .5rem; align-items: center; margin-top: 1rem; }
  `]
})
export class InvoiceReceiptComponent {
  @Input({ required: true }) invoice!: Invoice;
  @Output() readonly closed = new EventEmitter<void>();
  @Output() readonly received = new EventEmitter<void>();
  private readonly api = inject(EstoqueService);
  private readonly i18n = inject(TranslationService);
  pedido: RecebimentoInvoice | null = null;
  revisao: RevisaoRecebimentoInvoice[] = [];
  busy = false;
  conferido = false;
  completed = 0;
  message = '';

  get ready(): boolean {
    return this.revisao.length > 0 && this.revisao.every(item => item.problemas.length === 0);
  }

  invalidate(): void {
    this.revisao = [];
    this.conferido = false;
    this.message = '';
  }

  remove(index: number): void {
    this.pedido?.linhas.splice(index, 1);
    this.invalidate();
  }

  async loadFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || this.busy || this.completed) return;
    this.pedido = null;
    this.invalidate();
    this.busy = true;
    try {
      this.pedido = { requisicaoId: crypto.randomUUID(), linhas: await readInvoiceReceiptFile(file) };
    } catch (error) {
      this.message = this.i18n.translate(`estoque.receipt.error.${error instanceof InvoiceReceiptFileError ? error.code : 'file'}`);
    } finally {
      this.busy = false;
    }
    if (this.pedido) await this.preview();
  }

  async preview(): Promise<void> {
    if (!this.pedido?.linhas.length || this.busy || this.completed) return;
    this.invalidate();
    this.busy = true;
    try {
      this.revisao = await firstValueFrom(this.api.revisarRecebimentoInvoice(this.invoice.id!, this.pedido));
    } catch (error) {
      this.showApiError(error);
    } finally {
      this.busy = false;
    }
  }

  async receive(): Promise<void> {
    if (!this.pedido || !this.ready || !this.conferido || this.busy || this.completed) return;
    this.message = '';
    this.busy = true;
    try {
      const result = await firstValueFrom(this.api.receberInvoice(this.invoice.id!, this.pedido));
      this.completed = result.registradas;
      this.received.emit();
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 409 && Array.isArray(error.error?.revisao)) {
        this.revisao = error.error.revisao;
        this.conferido = false;
        this.message = this.i18n.translate('estoque.receipt.error.changed');
      } else {
        this.showApiError(error);
      }
    } finally {
      this.busy = false;
    }
  }

  private showApiError(error: unknown): void {
    this.message = this.i18n.translateApiError(
      error instanceof HttpErrorResponse ? error.error : null, 'estoque.receipt.error.api');
  }
}
