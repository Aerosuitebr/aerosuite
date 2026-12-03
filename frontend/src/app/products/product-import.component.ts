import { Component, EventEmitter, Output, inject } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextareaModule } from 'primeng/inputtextarea';
import { TranslatePipe } from '../core/translate.pipe';
import { ProductImportReview, ProductService } from '../core/product.service';
import { ImportSheetError, MAX_PRODUCT_IMPORT_BYTES, parseProductImport, productImportFileText } from './product-import-sheet';

@Component({
  standalone: true,
  selector: 'app-product-import',
  imports: [CommonModule, FormsModule, ButtonModule, DialogModule, InputTextareaModule, TranslatePipe],
  template: `
    <p-dialog [header]="'products.import.title' | translate" [visible]="true" [modal]="true"
              appendTo="body" styleClass="product-import-dialog"
              [closable]="!busy" [closeOnEscape]="!busy" [draggable]="false" [resizable]="false"
              [style]="{ width: '58rem', maxWidth: '96vw' }" (onHide)="closed.emit()">
      <div class="import-setup">
        <p>{{ 'products.import.instructions' | translate }}</p>
        <label for="product-import-file">{{ 'products.import.file' | translate }}</label>
        <input id="product-import-file" type="file" accept=".xlsx,.xls,.csv" [disabled]="busy"
               (change)="loadFile($event)">
        <label for="product-import-source">{{ 'products.import.source' | translate }}</label>
        <textarea pInputTextarea id="product-import-source" rows="5"
                  [maxLength]="maxInputSize" [disabled]="busy" [ngModel]="source"
                  (ngModelChange)="changeSource($event)"
                  [placeholder]="'products.import.placeholder' | translate"></textarea>
        <button pButton type="button" class="p-button-outlined" icon="pi pi-check"
                [disabled]="busy || !source.trim()" [loading]="busy && action === 'review'"
                [label]="'products.import.review' | translate" (click)="validate()"></button>
      </div>

      <p *ngIf="message" role="alert" class="import-error">{{ message | translate }}</p>
      <p *ngIf="created" role="status" class="import-success">
        {{ 'products.import.created' | translate: { count: created.toString() } }}
      </p>
      <ng-container *ngIf="review.length">
        <p role="status">{{ 'products.import.summary' | translate: { ready: readyCount.toString(), total: review.length.toString() } }}</p>
        <div class="import-table">
          <table>
            <thead><tr>
              <th scope="col">P/N</th>
              <th scope="col">{{ 'products.import.description' | translate }}</th>
              <th scope="col">{{ 'products.import.manufacturer' | translate }}</th>
              <th scope="col">{{ 'products.import.status' | translate }}</th>
            </tr></thead>
            <tbody><tr *ngFor="let item of review">
              <td>{{ item.row.pn }}</td>
              <td>{{ item.row.description }}</td>
              <td>{{ item.row.manufacturer }}</td>
              <td>
                <ul *ngIf="item.issues.length; else ready" class="import-issues">
                  <li *ngFor="let issue of item.issues">{{ ('products.import.issue.' + issue) | translate }}</li>
                </ul>
                <ng-template #ready>{{ 'products.import.ready' | translate }}</ng-template>
              </td>
            </tr></tbody>
          </table>
        </div>
      </ng-container>
      <ng-template pTemplate="footer">
        <button pButton type="button" class="p-button-text" [disabled]="busy"
                [label]="'products.import.close' | translate" (click)="closed.emit()"></button>
        <button pButton type="button" icon="pi pi-save" [disabled]="busy || !readyCount"
                [loading]="busy && action === 'save'"
                [label]="'products.import.save' | translate: { count: readyCount.toString() }" (click)="save()"></button>
      </ng-template>
    </p-dialog>
  `,
  styles: [`
    .import-setup { display: grid; gap: .65rem; }
    .import-setup p { margin-top: 0; }
    .import-setup button { justify-self: start; }
    textarea { width: 100%; }
    .import-table { max-height: 48vh; overflow: auto; }
    table { width: 100%; border-collapse: collapse; }
    th, td { padding: .65rem; text-align: left; vertical-align: top; overflow-wrap: anywhere;
      border-bottom: 1px solid var(--surface-border, #d6dce6); }
    th { position: sticky; top: 0; background: var(--surface-card, #fff); }
    .import-issues { margin: 0; padding-left: 1rem; }
    .import-error { color: var(--red-700, #b42318); }
    .import-success { color: var(--green-700, #067647); }
  `]
})
export class ProductImportComponent {
  private readonly api = inject(ProductService);
  @Output() readonly closed = new EventEmitter<void>();
  @Output() readonly saved = new EventEmitter<void>();
  readonly maxInputSize = MAX_PRODUCT_IMPORT_BYTES;
  source = '';
  review: ProductImportReview[] = [];
  created = 0;
  message = '';
  action: 'file' | 'review' | 'save' | null = null;

  get busy(): boolean { return this.action !== null; }

  get readyCount(): number {
    return this.review.filter(item => item.issues.length === 0).length;
  }

  changeSource(value: string): void {
    this.source = value;
    this.review = [];
    this.message = '';
    this.created = 0;
  }

  async loadFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || this.busy) return;
    this.action = 'file';
    this.changeSource('');
    try {
      this.changeSource(await productImportFileText(file));
    } catch (error) {
      this.message = error instanceof ImportSheetError
        ? `products.import.error.${error.code}` : 'products.import.error.file';
    } finally {
      this.action = null;
    }
  }

  async validate(): Promise<void> {
    if (this.busy) return;
    this.action = 'review';
    this.review = [];
    this.message = '';
    try {
      const rows = await parseProductImport(this.source);
      this.review = await firstValueFrom(this.api.reviewImport(rows));
    } catch (error) {
      this.message = error instanceof ImportSheetError
        ? `products.import.error.${error.code}` : 'products.import.error.review';
    } finally {
      this.action = null;
    }
  }

  async save(): Promise<void> {
    if (this.busy || !this.readyCount) return;
    this.action = 'save';
    this.message = '';
    this.created = 0;
    const ready = this.review.filter(item => item.issues.length === 0);
    try {
      const result = await firstValueFrom(this.api.importProducts(ready.map(item => item.row)));
      this.created = result.created;
      this.review = this.review.map(item => item.issues.length ? item : { ...item, issues: ['imported'] });
      this.saved.emit();
    } catch (error: unknown) {
      this.message = 'products.import.error.save';
      if (error instanceof HttpErrorResponse && error.status === 409 && Array.isArray(error.error)
          && error.error.length === ready.length) {
        const latest: ProductImportReview[] = error.error;
        let index = 0;
        this.review = this.review.map(item => item.issues.length ? item : latest[index++]);
      } else {
        this.review = [];
      }
    } finally {
      this.action = null;
    }
  }
}
