import { Component, Input, Output, EventEmitter, OnChanges, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { DropdownModule } from 'primeng/dropdown';
import { InputTextareaModule } from 'primeng/inputtextarea';
import { OSService, OS, MecanicoOption } from '../core/os.service';
import { OsChecklistInspecaoComponent } from './os-checklist-inspecao.component';
import { AuthService } from '../auth/auth.service';
import { TranslatePipe } from '../core/translate.pipe';
import { OsEtiquetaDialogComponent } from './fluxo/os-etiqueta-dialog.component';

@Component({
  selector: 'app-os-execucao', standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, ButtonModule, DropdownModule, InputTextareaModule, TranslatePipe, OsEtiquetaDialogComponent, OsChecklistInspecaoComponent],
  template: `
    <section class="execucao" *ngIf="os">
      <h3>Execução da ordem de serviço</h3>
      <p><strong>Responsável:</strong> {{ os.mecanicoResponsavelNome || 'Sem atribuição' }} ·
        <strong>Execução:</strong> {{ labels[os.statusExecucao || 'NAO_INICIADA'] || os.statusExecucao }}</p>
      <div class="acoes">
        <a pButton label="Histórico do fluxo" icon="pi pi-history" [routerLink]="['/os/fluxo/os', os.id]"></a>
        <a pButton label="Não conformidades da OS" icon="pi pi-exclamation-triangle" routerLink="/nrc" [queryParams]="{osId: os.id}"></a>
        <button pButton type="button" label="Etiqueta" icon="pi pi-print" (click)="etiqueta = true"></button>
      </div>
      <div *ngIf="podeGerir" class="atribuicao">
        <label [for]="'mecanico-' + osId">Encaminhar para</label>
        <p-dropdown [inputId]="'mecanico-' + osId" [options]="mecanicos" optionLabel="nome" optionValue="id"
                    [(ngModel)]="mecanicoId" [ngModelOptions]="{standalone:true}" placeholder="Selecione o mecânico" appendTo="body"></p-dropdown>
        <button pButton type="button" label="Encaminhar" (click)="encaminhar()" [disabled]="busy || !mecanicoId || !!os.execucaoFinalizadaEm"></button>
      </div>
      <app-os-checklist-inspecao *ngIf="os.checklistInspecao?.length" modo="execucao" [itens]="os.checklistInspecao"
        [editavel]="!busy && podeEditarInspecao" (marcado)="marcarItem($event)"></app-os-checklist-inspecao>
      <section class="complementares" *ngIf="os.servicosComplementares?.length" [class.completo]="!pendentesComplementares"
        aria-labelledby="exec-complementares-titulo">
        <div class="cabeca">
          <h4 id="exec-complementares-titulo">{{ 'os.complementares.execucao.titulo' | translate }}</h4>
          <strong>{{ 'os.complementares.execucao.progresso' | translate:{ atendidos: totalComplementares - pendentesComplementares + '', total: totalComplementares + '' } }}</strong>
        </div>
        <p>{{ 'os.complementares.execucao.instrucao' | translate }}</p>
        <ul>
          <li *ngFor="let servico of os.servicosComplementares" [class.atendido]="servico.concluidoEm">
            <label [class.bloqueada]="!podeEditarInspecao || busy">
              <input type="checkbox" [checked]="!!servico.concluidoEm" [disabled]="!podeEditarInspecao || busy"
                [attr.aria-label]="servico.nome" (change)="marcarComplementar(servico.servicoId, $any($event.target).checked)">
              <span>
                <strong>{{ servico.nome }}</strong>
                <small *ngIf="servico.observacao">{{ servico.observacao }}</small>
                <small *ngIf="servico.concluidoEm && servico.concluidoPorNome">{{ 'os.complementares.atendidoPor' | translate:{ nome: servico.concluidoPorNome } }}</small>
              </span>
            </label>
          </li>
        </ul>
      </section>
      <section class="inspecao">
        <h4>Panes da aeronave</h4>
        <div class="panes-grid">
          <div>
            <label [for]="'panes-piloto-' + osId">Relatadas pelo piloto</label>
            <textarea pInputTextarea [id]="'panes-piloto-' + osId" [(ngModel)]="panesPiloto"
                      [ngModelOptions]="{standalone:true}" [readOnly]="!podeEditarInspecao" [disabled]="busy"
                      maxlength="10000" rows="3"></textarea>
          </div>
          <div>
            <label [for]="'panes-mecanico-' + osId">Identificadas pelo mecânico</label>
            <textarea pInputTextarea [id]="'panes-mecanico-' + osId" [(ngModel)]="panesMecanico"
                      [ngModelOptions]="{standalone:true}" [readOnly]="!podeEditarInspecao" [disabled]="busy"
                      maxlength="10000" rows="3"></textarea>
          </div>
        </div>
        <button *ngIf="podeEditarInspecao" pButton type="button" class="p-button-outlined" label="Salvar panes"
                [disabled]="busy || !panesAlteradas" (click)="salvarPanes()"></button>
      </section>
      <label [for]="'observacao-execucao-' + osId">Observação / justificativa</label>
      <textarea pInputTextarea [id]="'observacao-execucao-' + osId" [(ngModel)]="observacao"
                [ngModelOptions]="{standalone:true}" maxlength="2000" rows="2"></textarea>
      <div class="acoes" *ngIf="podeExecutar">
        <button *ngIf="!os.statusExecucao || os.statusExecucao === 'NAO_INICIADA'" pButton type="button" label="Iniciar" icon="pi pi-play" (click)="executar('iniciar')" [disabled]="busy"></button>
        <button *ngIf="os.statusExecucao === 'EM_ANDAMENTO'" pButton type="button" label="Pausar" icon="pi pi-pause" (click)="executar('pausar')" [disabled]="busy"></button>
        <button *ngIf="os.statusExecucao === 'PAUSADA'" pButton type="button" label="Retomar" icon="pi pi-play" (click)="executar('retomar')" [disabled]="busy"></button>
        <button *ngIf="os.statusExecucao === 'EM_ANDAMENTO' || os.statusExecucao === 'PAUSADA'" pButton type="button" label="Finalizar execução" icon="pi pi-check" (click)="executar('finalizar')" [disabled]="busy || pendentes > 0 || panesAlteradas"></button>
      </div>
      <p *ngIf="panesAlteradas && podeEditarInspecao">Salve as alterações nas panes antes de finalizar.</p>
      <p *ngIf="pendentesChecklist && podeEditarInspecao">{{ 'os.checklist.execucao.aviso' | translate }}</p>
      <p *ngIf="pendentesComplementares && podeEditarInspecao">{{ 'os.complementares.execucao.aviso' | translate }}</p>
      <p role="status" *ngIf="message">{{ message }}</p>
      <app-os-etiqueta-dialog [(visible)]="etiqueta" [os]="etiquetaOs"></app-os-etiqueta-dialog>
    </section>`,
  styles: [`.execucao{padding:1rem;margin:1rem 0;border:1px solid var(--surface-border);border-radius:12px}.acoes,.atribuicao{display:flex;gap:.75rem;flex-wrap:wrap;align-items:center;margin:1rem 0}label{display:block}textarea{width:100%;margin:.5rem 0;resize:vertical}
    .inspecao{margin:1rem 0;padding:1rem;border:1px solid var(--surface-border);border-radius:12px}
    .inspecao h4{margin:0 0 .75rem}
    .panes-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,16rem),1fr));gap:1rem}
    .complementares{margin:1rem 0;padding:1rem;border:1px solid var(--surface-border);border-radius:12px}
    .complementares.completo{background:#f0fdf4;border-color:#bbf7d0}
    .complementares .cabeca{display:flex;justify-content:space-between;gap:.75rem;align-items:center}
    .complementares h4,.complementares p{margin:0}
    .complementares p{margin:.35rem 0 .75rem;color:var(--text-color-secondary,#50647d)}
    .complementares ul{list-style:none;margin:0;padding:0;display:grid;gap:.5rem}
    .complementares li{border:1px solid var(--surface-border);border-radius:.7rem;background:var(--surface-card,#fff);transition:background-color 200ms ease,border-color 200ms ease}
    .complementares li.atendido{background:#f0fdf4;border-color:#86efac}
    .complementares label{display:flex;gap:.75rem;align-items:flex-start;padding:.75rem 1rem}
    .complementares label:not(.bloqueada){cursor:pointer}
    .complementares input{width:1.75rem;height:1.75rem;margin-top:.1rem;accent-color:#16a34a;flex:0 0 auto}
    .complementares strong,.complementares small{display:block;overflow-wrap:anywhere}
    .complementares small{color:#64748b;font-weight:400;line-height:1.4}`]
})
export class OsExecucaoComponent implements OnChanges {
  @Input() osId: number | null = null;
  @Output() osChanged = new EventEmitter<OS>();
  private api = inject(OSService);
  private auth = inject(AuthService);
  os: OS | null = null;
  mecanicos: MecanicoOption[] = [];
  mecanicoId: number | null = null;
  observacao = '';
  message = '';
  busy = false;
  etiqueta = false;
  labels: Record<string,string> = { NAO_INICIADA:'Não iniciada', EM_ANDAMENTO:'Em andamento', PAUSADA:'Pausada', FINALIZADA:'Finalizada' };
  get podeGerir() { return ['ADMIN','ADMINISTRADOR','COORDENADOR','DIRETOR'].includes(this.auth.getCurrentUser()?.perfil?.codigo?.toUpperCase() || ''); }
  get podeExecutar() { return !!this.os?.mecanicoResponsavelId && (['ADMIN','ADMINISTRADOR'].includes(this.auth.getCurrentUser()?.perfil?.codigo || '') || this.os.mecanicoResponsavelId === this.auth.getCurrentUser()?.id); }
  get etiquetaOs() { return this.os ? { id: this.os.id!, codigo: `OS${this.os.id}`, cliente: this.os.clienteNome, partNumber: this.os.partNumber, serialNumber: this.os.serialNumber } : null; }
  panesPiloto = '';
  panesMecanico = '';

  get pendentesChecklist() { return this.os?.checklistInspecao?.filter(item => !item.concluidoEm).length ?? 0; }
  get totalComplementares() { return this.os?.servicosComplementares?.length ?? 0; }
  get pendentesComplementares() { return this.os?.servicosComplementares?.filter(item => !item.concluidoEm).length ?? 0; }
  get pendentes() { return this.pendentesChecklist + this.pendentesComplementares; }
  get podeEditarInspecao() {
    return !!this.os && (this.podeGerir || this.podeExecutar) &&
      !this.os.execucaoFinalizadaEm && !this.os.dataConclusaoServ && !this.os.dataFechamento;
  }
  get panesAlteradas() {
    return this.panesPiloto !== (this.os?.panesPiloto ?? '') || this.panesMecanico !== (this.os?.panesMecanico ?? '');
  }

  marcarComplementar(servicoId: number, concluido: boolean) {
    if (!this.osId || !this.podeEditarInspecao || this.busy) return;
    this.busy = true;
    this.api.marcarServicoComplementar(this.osId, servicoId, concluido).subscribe({
      next: os => this.concluido(os), error: e => this.erro(e)
    });
  }

  marcarItem({ id, concluido }: { id: string; concluido: boolean }) {
    if (!this.osId || !this.podeEditarInspecao || this.busy) return;
    this.busy = true;
    this.api.marcarChecklistInspecao(this.osId, id, concluido).subscribe({
      next: os => this.concluido(os), error: e => this.erro(e)
    });
  }

  salvarPanes() {
    if (!this.osId || !this.podeEditarInspecao || !this.panesAlteradas || this.busy) return;
    this.busy = true;
    this.api.salvarPanes(this.osId, this.panesPiloto, this.panesMecanico,
      this.os?.panesPiloto ?? null, this.os?.panesMecanico ?? null).subscribe({
      next: os => { this.carregarPanes(os); this.concluido(os); }, error: e => this.erro(e)
    });
  }

  private carregarPanes(os: OS) {
    this.panesPiloto = os.panesPiloto ?? '';
    this.panesMecanico = os.panesMecanico ?? '';
  }

  ngOnChanges() {
    this.os = null; this.message = ''; this.observacao = '';
    if (!this.osId) return;
    const id = this.osId;
    this.api.getById(id).subscribe({next:os => { if (this.osId === id) {this.os = os; this.carregarPanes(os); this.mecanicoId = os.mecanicoResponsavelId ?? null;} }, error:e => this.erro(e)});
    if (this.podeGerir) this.api.listarMecanicos().subscribe({next:items => this.mecanicos = items, error:e => this.erro(e)});
  }
  encaminhar() {
    if (!this.osId || !this.mecanicoId || this.busy) return;
    this.busy = true;
    this.api.encaminhar(this.osId, this.mecanicoId, this.observacao).subscribe({next:os => this.concluido(os), error:e => this.erro(e)});
  }
  executar(acao:'iniciar'|'pausar'|'retomar'|'finalizar') {
    if (!this.osId || this.busy) return;
    this.busy = true;
    const methods = {iniciar:this.api.iniciarExecucao.bind(this.api),pausar:this.api.pausarExecucao.bind(this.api),retomar:this.api.retomarExecucao.bind(this.api),finalizar:this.api.finalizarExecucao.bind(this.api)};
    methods[acao](this.osId,this.observacao).subscribe({next:os => this.concluido(os),error:e => this.erro(e)});
  }
  private concluido(os:OS) { this.os = os; this.busy = false; this.observacao = ''; this.message = 'Operação registrada.'; this.osChanged.emit(os); }
  private erro(e:any) { this.busy = false; this.message = e?.error?.message || e?.error?.error || 'Não foi possível registrar a operação.'; }
}
