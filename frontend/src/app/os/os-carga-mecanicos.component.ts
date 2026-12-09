import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { TagModule } from 'primeng/tag';
import { SelectButtonModule } from 'primeng/selectbutton';
import { DialogModule } from 'primeng/dialog';
import { ToastModule } from 'primeng/toast';
import { TooltipModule } from 'primeng/tooltip';
import { InputTextModule } from 'primeng/inputtext';
import { ProgressSpinnerModule } from 'primeng/progressspinner';
import { MessageService } from 'primeng/api';
import { Observable, Subscription } from 'rxjs';
import { OSService, OS, OSCargaDashboard, OSCargaMecanico } from '../core/os.service';
import { AuthService } from '../auth/auth.service';
import { ListFontScaleControlComponent } from '../shared/list-font-scale/list-font-scale-control.component';
import { ListFontScaleService } from '../shared/list-font-scale/list-font-scale.service';
import { PageHeroComponent } from '../shared/page-hero/page-hero.component';

type TipoCarga = 'ATRIBUIDAS' | 'EM_ANDAMENTO' | 'CONCLUIDAS' | 'CARGA_ATUAL' | 'ALERTA_5_DIAS' | 'SEM_ATRIBUICAO';
const faixasCarga = [
  { max: 0, nivel: 'livre', rotulo: 'Livre', intervalo: '0' },
  { max: 3, nivel: 'baixa', rotulo: 'Carga baixa', intervalo: '1–3' },
  { max: 7, nivel: 'moderada', rotulo: 'Moderada', intervalo: '4–7' },
  { max: 12, nivel: 'alta', rotulo: 'Alta', intervalo: '8–12' },
  { max: Infinity, nivel: 'critica', rotulo: 'Sobrecarregado', intervalo: '13+' }
];
const normalizarNome = (nome: string) => nome.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
const formatoMedia = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

@Component({
  standalone: true,
  selector: 'app-os-carga-mecanicos',
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    ButtonModule,
    TagModule,
    SelectButtonModule,
    DialogModule,
    ToastModule,
    TooltipModule,
    InputTextModule,
    ProgressSpinnerModule,
    ListFontScaleControlComponent,
    PageHeroComponent
  ],
  providers: [MessageService],
  template: `
    <p-toast></p-toast>
    <div class="carga-shell">
      <app-page-hero variant="navy" title="Carga de mecânicos" titleIcon="pi-calendar"
        subtitle="Compare a carga atual da equipe e acompanhe a fila de ordens de serviço." [hasActions]="true">
        <div actions class="hero-controls">
          <button pButton type="button" icon="pi pi-arrow-left" class="p-button-outlined p-button-sm"
                  label="Ordens de serviço" routerLink="/os"></button>
          <span class="periodo-label">Período</span>
          <p-selectButton
            [options]="periodos"
            [(ngModel)]="periodo"
            optionLabel="label"
            optionValue="value"
            (onChange)="carregar()">
          </p-selectButton>
        </div>
      </app-page-hero>

      <section class="kpi-row" *ngIf="dashboard">
        <article class="kpi kpi-fila">
          <button type="button" class="kpi-acao"
                [class.is-zero]="!dashboard.totalSemAtribuicao"
                [disabled]="!dashboard.totalSemAtribuicao"
                (click)="abrirFila('SEM_ATRIBUICAO')"
                pTooltip="Ver OS aguardando distribuição">
          <div class="kpi-icon"><i class="pi pi-inbox"></i></div>
          <div>
            <div class="kpi-value">{{ dashboard.totalSemAtribuicao }}</div>
            <div class="kpi-label">Aguardando distribuição</div>
          </div>
            <i class="pi pi-arrow-right" *ngIf="dashboard.totalSemAtribuicao" aria-hidden="true"></i>
          </button>
          <div class="fila-divisor">
          <button type="button" class="fila-antiga" [disabled]="!dashboard.totalAlertaSemAtribuicao5Dias"
                  (click)="abrirFila('ALERTA_5_DIAS')">
            <i class="pi pi-exclamation-circle" aria-hidden="true"></i>
            <span><strong>{{ dashboard.totalAlertaSemAtribuicao5Dias }} OS atrasadas</strong>
              <small>Sem atribuição há mais de 5 dias</small></span>
            <i class="pi pi-arrow-right" *ngIf="dashboard.totalAlertaSemAtribuicao5Dias" aria-hidden="true"></i>
          </button>
          </div>
        </article>
        <button type="button" class="kpi kpi-interativo kpi--live" (click)="abrirCargaEquipe('EM_ANDAMENTO')">
          <div class="kpi-icon"><i class="pi pi-bolt"></i></div>
          <div>
            <div class="kpi-value">{{ dashboard.totalEmAndamento }}</div>
            <div class="kpi-label">Em andamento (geral)</div>
          </div>
          <i class="pi pi-arrow-right" aria-hidden="true"></i>
        </button>
        <button type="button" class="kpi kpi-interativo kpi--range" (click)="abrirCargaEquipe('CONCLUIDAS')"
                pTooltip="Total de OS com execução finalizada pela equipe no período selecionado">
          <div class="kpi-icon"><i class="pi pi-calendar"></i></div>
          <div>
            <div class="kpi-value">{{ totalConcluidas }}</div>
            <div class="kpi-label">{{ rotuloConcluidas }} pela equipe</div>
          </div>
          <i class="pi pi-arrow-right" aria-hidden="true"></i>
        </button>
        <button type="button" class="kpi kpi-interativo" (click)="mostrarLivres(tituloEquipe)"
                [attr.aria-pressed]="apenasLivres">
          <div class="kpi-icon"><i class="pi pi-users" aria-hidden="true"></i></div>
          <div>
            <div class="kpi-value">{{ semCarga }}</div>
            <div class="kpi-label">Mecânicos sem OS abertas</div>
          </div>
          <i class="pi pi-arrow-right" aria-hidden="true"></i>
        </button>
      </section>

      <section class="estado-execucao" [attr.data-estado]="estadoFila" aria-labelledby="titulo-estado-execucao" *ngIf="dashboard && !loading">
        <span class="estado-execucao-icone">
          <i class="pi" [ngClass]="estadoFila === 'critico' ? 'pi-exclamation-circle' : estadoFila === 'atencao' ? 'pi-clock' : 'pi-check-circle'" aria-hidden="true"></i>
        </span>
        <div>
          <h2 id="titulo-estado-execucao">Status operacional</h2>
          <p class="estado-fila">{{ estadoFila === 'critico' ? 'Fila com atrasos' : estadoFila === 'atencao' ? 'Fila aguardando distribuição' : 'Sem fila de distribuição' }}</p>
          <p><strong>{{ dashboard.totalEmAndamento ? 'Há OS em andamento.' : 'Nenhuma OS em andamento.' }}</strong></p>
          <p *ngIf="equipe.length && semCarga === equipe.length">Toda a equipe está sem OS abertas e pode receber novas atribuições.</p>
          <p *ngIf="dashboard.totalSemAtribuicao">{{ dashboard.totalSemAtribuicao }} {{ dashboard.totalSemAtribuicao === 1 ? 'OS aguarda' : 'OS aguardam' }} distribuição.</p>
        </div>
      </section>

      <section class="board" *ngIf="dashboard">
        <div class="equilibrio" *ngIf="equipe.length && !loading">
          <div>
            <h2>Disponibilidade da equipe</h2>
            <p class="diagnostico" [class.critico]="sobrecarregados > 0" [class.disponivel]="semCarga === equipe.length">
              <i class="pi" [ngClass]="semCarga === equipe.length ? 'pi-check-circle' : sobrecarregados ? 'pi-exclamation-circle' : 'pi-chart-bar'"
                 aria-hidden="true"></i>
              {{ diagnosticoCarga }}
            </p>
            <span class="media-equipe">{{ cargaMedia }} OS por mecânico em média</span>
          </div>
          <ul class="legenda-carga" aria-label="Distribuição dos mecânicos por faixa de carga">
            <li *ngFor="let faixa of distribuicao" [attr.data-carga]="faixa.nivel">
              <strong>{{ faixa.quantidade }}</strong> {{ faixa.rotulo }}
              <small>{{ faixa.intervalo }} OS</small>
            </li>
          </ul>
        </div>
        <div class="board-head">
          <div>
            <h2 #tituloEquipe tabindex="-1">Mais disponíveis primeiro</h2>
            <small class="ordem-equipe"><i class="pi pi-sort-amount-up-alt" aria-hidden="true"></i> Ordem crescente de carga atual</small>
          </div>
          <label class="busca-equipe">
            <i class="pi pi-search" aria-hidden="true"></i>
            <input pInputText type="search" aria-label="Buscar mecânico" placeholder="Buscar mecânico"
                   [ngModel]="buscaMecanico" (ngModelChange)="filtrarEquipe($event)" />
          </label>
        </div>
        <div class="filtro-livres" *ngIf="apenasLivres">
          <button type="button" (click)="apenasLivres = false; filtrarEquipe(buscaMecanico)">Limpar filtro de mecânicos livres</button>
        </div>

        <div class="loading-block" *ngIf="loading">
          <p-progressSpinner strokeWidth="3" [style]="{width: '42px', height: '42px'}"></p-progressSpinner>
        </div>

        <div class="mech-list" *ngIf="!loading">
          <article class="mech-card" *ngFor="let row of equipeVisivel" [attr.data-carga]="row.faixa.nivel">
            <div class="mech-identity">
              <div class="avatar avatar-carga" aria-hidden="true">{{ iniciais(row.mecanicoNome) }}</div>
              <div>
                <h3><button class="abrir-carga" type="button" (click)="abrirLista(row, 'CARGA_ATUAL')"
                            [attr.aria-label]="'Ver carga atual de ' + row.mecanicoNome">{{ row.mecanicoNome }}</button></h3>
              </div>
            </div>

            <div class="metrics">
              <button type="button" class="metric metric--load"
                      (click)="abrirLista(row, 'CARGA_ATUAL')"
                      pTooltip="Ver todas as OS abertas deste mecânico">
                <span class="estado-carga"><i class="pi pi-circle-fill" aria-hidden="true"></i> {{ row.cargaAtual === 0 ? 'Livre' : row.faixa.rotulo }}</span>
                <span class="metric-value">{{ row.cargaAtual }} <small>OS</small></span>
                <span class="metric-label">Carga atual</span>
              </button>
              <button type="button" class="metric"
                      (click)="abrirLista(row, 'ATRIBUIDAS')"
                      pTooltip="OS atribuídas neste período">
                <span class="metric-value">{{ row.atribuidasPeriodo }}</span>
                <span class="metric-label">Atribuídas</span>
              </button>
              <button type="button" class="metric metric--live"
                      (click)="abrirLista(row, 'EM_ANDAMENTO')"
                      pTooltip="OS com execução iniciada (em andamento ou pausada)">
                <span class="metric-value">{{ row.emAndamentoPeriodo }}</span>
                <span class="metric-label">Em execução</span>
              </button>
              <button type="button" class="metric metric--done"
                      (click)="abrirLista(row, 'CONCLUIDAS')"
                      pTooltip="OS concluídas/fechadas neste período">
                <span class="metric-value">{{ row.concluidasPeriodo }}</span>
                <span class="metric-label">{{ rotuloConcluidas }}</span>
              </button>
            </div>
          </article>

          <div class="empty-board" *ngIf="!dashboard.mecanicos?.length">
            <i class="pi pi-users"></i>
            <p>Nenhum mecânico ativo com perfil MECANICO.</p>
          </div>
          <p class="empty-board" role="status" *ngIf="dashboard.mecanicos.length && !equipeVisivel.length">
            {{ apenasLivres && !buscaMecanico.trim() ? 'Nenhum mecânico sem OS abertas.' : 'Nenhum mecânico encontrado.' }}
          </p>
        </div>
      </section>
    </div>

    <p-dialog
      [(visible)]="showModal"
      [modal]="true"
      [blockScroll]="true"
      [draggable]="false"
      [resizable]="false"
      [style]="{width: '1080px', maxWidth: '96vw'}"
      [contentStyle]="{padding: '0'}"
      styleClass="carga-os-dialog"
      [showHeader]="false"
      (onHide)="fecharModal()">

      <div class="sheet" *ngIf="showModal">
        <div class="sheet-hero" [attr.data-tipo]="tipoSelecionado">
          <div class="sheet-hero-top">
            <div class="sheet-identity">
              <div class="avatar avatar--lg"
                   *ngIf="mecanicoSelecionado"
                   [attr.data-tone]="toneFor(mecanicoSelecionado.mecanicoNome)">
                {{ iniciais(mecanicoSelecionado.mecanicoNome) }}
              </div>
              <div class="avatar avatar--lg" *ngIf="!mecanicoSelecionado" data-tone="4">
                <i class="pi" [ngClass]="tipoSelecionado === 'ALERTA_5_DIAS' ? 'pi-exclamation-triangle' : 'pi-inbox'"></i>
              </div>
              <div>
                <p class="sheet-eyebrow">{{ labelTipo(tipoSelecionado) }}</p>
                <h2>{{ tituloModal }}</h2>
                <p class="sheet-period" *ngIf="dashboard && (isTipoMecanico || tipoSelecionado === 'CONCLUIDAS')">
                  {{ labelPeriodo }} · {{ formatPeriodoCurto(dashboard.dataInicio) }} → {{ formatPeriodoCurto(dashboard.dataFim) }}
                </p>
                <p class="sheet-period" *ngIf="tipoSelecionado === 'CARGA_ATUAL'">Snapshot atual · OS ainda abertas</p>
                <p class="sheet-period" *ngIf="tipoSelecionado === 'ALERTA_5_DIAS'">
                  OS sem mecânico com abertura há mais de 5 dias
                </p>
                <p class="sheet-period" *ngIf="tipoSelecionado === 'SEM_ATRIBUICAO'">
                  OS sem mecânico atribuído
                </p>
              </div>
            </div>
            <button pButton type="button" icon="pi pi-times" class="p-button-rounded p-button-text close-btn"
                    (click)="fecharModal()" aria-label="Fechar"></button>
          </div>

          <div class="sheet-stats">
            <div class="stat-pill">
              <strong>{{ osLista.length }}</strong>
              <span>OS na lista</span>
            </div>
            <div class="stat-pill" *ngIf="resumoStatus as rs">
              <strong>{{ rs.execucao }}</strong>
              <span>Em execução</span>
            </div>
            <div class="stat-pill" *ngIf="resumoStatus as rs">
              <strong>{{ rs.pausada }}</strong>
              <span>Pausadas</span>
            </div>
            <label class="search-wrap">
              <i class="pi pi-search" aria-hidden="true"></i>
              <input type="search" aria-label="Filtrar ordens de serviço" [(ngModel)]="filtroModal"
                     placeholder="Filtrar por OS, cliente, PN ou SN..." />
            </label>
            <app-list-font-scale-control [semTooltip]="true"></app-list-font-scale-control>
          </div>
        </div>

        <div class="sheet-body">
          <div class="sheet-loading" *ngIf="loadingModal">
            <p-progressSpinner strokeWidth="3" [style]="{width: '40px', height: '40px'}"></p-progressSpinner>
            <span>Carregando OS…</span>
          </div>

          <div class="os-cards list-results-scaled"
               [style.--list-result-font-scale]="listFontScale.scale()"
               *ngIf="!loadingModal">
            <button type="button" class="os-card" *ngFor="let os of osFiltradas; trackBy: trackOs"
                    (click)="abrirOs(os)">
              <div class="os-card-main">
                <div class="os-id-block">
                  <span class="os-badge">OS</span>
                  <strong>{{ formatOsLabel(os) }}</strong>
                </div>
                <p-tag [value]="labelStatus(os.statusOperacional)"
                       [severity]="severityStatus(os.statusOperacional)"></p-tag>
              </div>

              <div class="os-card-grid">
                <div>
                  <span class="meta-label">Cliente</span>
                  <span class="meta-value">{{ os.clienteNome || '—' }}</span>
                </div>
                <div>
                  <span class="meta-label">Tipo de serviço</span>
                  <span class="meta-value">{{ os.tipoServico || os.tipoServicoObj?.nome || '—' }}</span>
                </div>
                <div>
                  <span class="meta-label">P/N</span>
                  <span class="meta-value mono">{{ os.partNumber || '—' }}</span>
                </div>
                <div>
                  <span class="meta-label">S/N</span>
                  <span class="meta-value mono">{{ os.serialNumber || '—' }}</span>
                </div>
                <div>
                  <span class="meta-label">Abertura</span>
                  <span class="meta-value">{{ formatDateBr(os.dtAbertura) }}</span>
                </div>
                <div>
                  <span class="meta-label">{{ metaDataLabel }}</span>
                  <span class="meta-value">{{ metaDataValue(os) }}</span>
                </div>
              </div>

              <div class="os-card-foot">
                <span class="hint-open"><i class="pi pi-arrow-right"></i> Abrir ordem de serviço</span>
                <span class="exec">{{ labelExecucaoDetalhe(os.statusExecucao) }}</span>
              </div>
            </button>

            <div class="empty-list" *ngIf="!osFiltradas.length">
              <i class="pi pi-inbox"></i>
              <p *ngIf="filtroModal.trim()">Nenhuma OS corresponde ao filtro.</p>
              <p *ngIf="!filtroModal.trim()">Nenhuma OS neste recorte.</p>
            </div>
          </div>
        </div>
      </div>
    </p-dialog>
  `,
  styles: [`
    @import url('https://fonts.googleapis.com/css2?family=Manrope:wght@500;600;700;800&family=IBM+Plex+Sans:wght@400;500;600&display=swap');

    :host {
      display: block;
      --ink: #0b1220;
      --muted: #5b6b7c;
      --line: #d7e0ea;
      --surface: #f3f6f9;
      --card: #ffffff;
      --accent: #0e7490;
      --accent-soft: #ecfeff;
      --live: #b45309;
      --done: #047857;
      --alert: #b91c1c;
      font-family: 'IBM Plex Sans', 'Segoe UI', sans-serif;
      color: var(--ink);
    }

    .carga-shell {
      padding: 20px 24px 48px;
    }

    .hero {
      display: flex;
      justify-content: space-between;
      gap: 24px;
      align-items: flex-end;
      padding: 28px 32px;
      border-radius: 22px;
      background:
        radial-gradient(1200px 280px at 10% -40%, rgba(14, 116, 144, 0.28), transparent 55%),
        linear-gradient(145deg, #0f172a 0%, #1e293b 55%, #0f766e 140%);
      color: #f8fafc;
      box-shadow: 0 18px 40px rgba(15, 23, 42, 0.22);
      margin-bottom: 18px;
      flex-wrap: wrap;
    }

    .back-btn { color: #cbd5e1 !important; margin: 0 0 8px -8px; }
    .eyebrow {
      margin: 0;
      text-transform: uppercase;
      letter-spacing: 0.14em;
      font-size: 11px;
      color: #94a3b8;
      font-weight: 600;
    }
    .hero h1 {
      margin: 6px 0 8px;
      font-family: Manrope, sans-serif;
      font-size: clamp(1.7rem, 2.4vw, 2.2rem);
      font-weight: 800;
      letter-spacing: -0.03em;
    }
    .lead {
      margin: 0;
      max-width: 520px;
      color: #cbd5e1;
      line-height: 1.5;
      font-size: 0.95rem;
    }

    .hero-controls {
      display: flex;
      flex-direction: column;
      gap: 8px;
      align-items: flex-end;
    }
    .periodo-label {
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.12em;
      color: #94a3b8;
      font-weight: 600;
    }

    .kpi-row {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 12px;
      margin-bottom: 18px;
    }
    @media (max-width: 960px) {
      .kpi-row { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
    @media (max-width: 560px) {
      .kpi-row { grid-template-columns: 1fr; }
    }

    .kpi {
      display: flex;
      gap: 14px;
      align-items: center;
      background: var(--card);
      border: 1px solid var(--line);
      border-radius: 16px;
      padding: 16px 18px;
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
      text-align: left;
      width: 100%;
      font: inherit;
      color: inherit;
    }
    .kpi--click {
      cursor: pointer;
      transition: border-color .15s ease, box-shadow .15s ease, transform .15s ease;
    }
    .kpi--click:hover:not(:disabled) {
      border-color: #99f6e4;
      box-shadow: 0 10px 24px rgba(15, 23, 42, 0.08);
      transform: none;
    }
    .kpi--alert.kpi--click:hover:not(:disabled) {
      border-color: #fca5a5;
    }
    .kpi--click.is-zero,
    .kpi--click:disabled {
      opacity: 0.55;
      cursor: default;
      transform: none;
      box-shadow: none;
    }
    .kpi-icon {
      width: 42px; height: 42px; border-radius: 12px;
      display: grid; place-items: center;
      background: #eef2f7; color: #334155; font-size: 1rem;
    }
    .kpi--alert .kpi-icon { background: #fef2f2; color: var(--alert); }
    .kpi--live .kpi-icon { background: #fff7ed; color: var(--live); }
    .kpi--range .kpi-icon { background: var(--accent-soft); color: var(--accent); }
    .kpi-value {
      font-family: Manrope, sans-serif;
      font-size: 1.7rem;
      font-weight: 800;
      line-height: 1;
      letter-spacing: -0.03em;
    }
    .kpi-value--sm { font-size: 1.15rem; }
    .kpi-label { margin-top: 4px; color: var(--muted); font-size: 0.82rem; }

    .board {
      background: var(--card);
      border: 1px solid var(--line);
      border-radius: 20px;
      padding: 18px 18px 10px;
      box-shadow: 0 10px 30px rgba(15, 23, 42, 0.05);
    }
    .kpi-fila { display:grid; gap:8px; }
    .kpi-acao,.fila-antiga { border:1px solid transparent; border-radius:8px; background:transparent; font:inherit; color:inherit; text-align:left; }
    .kpi-acao { display:flex; align-items:center; gap:10px; padding:3px; }
    .kpi-acao > .pi,.fila-antiga > .pi-arrow-right,.kpi-interativo > .pi { margin-inline-start:auto; }
    .fila-divisor { border-block-start:1px solid var(--line); padding-top:9px; }
    .fila-antiga { display:flex; align-items:center; width:100%; gap:9px; padding:9px 10px;
      color:#991b1b; background:#fee2e2; border-color:#fca5a5; border-inline-start:4px solid #b91c1c; }
    .fila-antiga strong,.fila-antiga small { display:block; }
    .fila-antiga strong { font-size:1.12rem; font-weight:800; }
    .fila-antiga small { font-size:.74rem; margin-top:1px; }
    .fila-antiga:disabled { color:var(--muted); background:var(--surface); }
    .fila-antiga:disabled { border-color:transparent; }
    .estado-execucao { display:flex; align-items:flex-start; gap:12px; margin-bottom:16px;
      padding:13px 16px; border:1px solid var(--line); border-inline-start:3px solid var(--estado-cor);
      border-radius:12px; background:var(--estado-fundo); }
    .estado-execucao[data-estado='critico'] { --estado-cor:#991b1b; --estado-fundo:#fef2f2; }
    .estado-execucao[data-estado='atencao'] { --estado-cor:#854d0e; --estado-fundo:#fffbeb; }
    .estado-execucao[data-estado='regular'] { --estado-cor:#166534; --estado-fundo:#f0fdf4; }
    .estado-execucao-icone { display:grid; place-items:center; flex:0 0 32px; height:32px; color:var(--estado-cor);
      background:var(--card); border:1px solid var(--line); border-radius:9px; }
    .estado-execucao h2 { margin:0 0 4px; font:750 1rem Manrope,sans-serif; }
    .estado-execucao p { margin:2px 0 0; color:var(--muted); font-size:.86rem; }
    .estado-execucao .estado-fila { color:var(--estado-cor); font-weight:750; }
    .estado-execucao strong { color:var(--ink); }
    .kpi-interativo { cursor:pointer; }
    .kpi-interativo,.kpi-fila,.mech-card,.metrics .metric { transition:transform .2s ease,border-color .2s ease,box-shadow .2s ease,background .2s ease; }
    .kpi-interativo:hover,.kpi-interativo:focus-visible,.kpi-fila:has(button:not(:disabled):hover),
    .kpi-fila:has(button:focus-visible) { border-color:#2563eb; box-shadow:0 8px 20px rgba(15,23,42,.08); }
    @media (hover:hover) and (prefers-reduced-motion:no-preference) {
      .kpi-interativo:hover,.kpi-fila:has(button:not(:disabled):hover),.mech-card:hover,.metrics .metric:hover { transform:translateY(-2px); }
    }
    @media (prefers-reduced-motion:reduce) {
      .kpi-interativo,.kpi-fila,.mech-card,.metrics .metric { transition:none; }
    }
    .kpi-interativo[aria-pressed='true'] { border-color:#2563eb; background:#f8fbff; }
    .kpi-acao:not(:disabled),.fila-antiga:not(:disabled) { cursor:pointer; }
    .kpi-acao:hover:not(:disabled),.fila-antiga:hover:not(:disabled) { border-color:#2563eb; }
    .board-head,.equilibrio {
      display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap;
    }
    .board-head { padding:4px 8px 14px; }
    .ordem-equipe,.media-equipe { color:var(--muted); font-size:.8rem; }
    .diagnostico { display:flex; align-items:center; gap:6px; margin:5px 0 2px; font-size:1.13rem; font-weight:750; }
    .diagnostico.disponivel { color:#166534; }
    .diagnostico.critico { color:#991b1b; }
    .filtro-livres { margin:0 8px 12px; }
    .filtro-livres button { color:#1d4ed8; border:1px solid var(--line); background:#f0f6ff; padding:6px 10px; border-radius:8px; cursor:pointer; }
    .equilibrio { margin-bottom:16px; padding:12px; border:1px solid var(--line); border-radius:12px; background:var(--surface); }
    .board-head h2,.equilibrio h2 {
      margin: 0; font-family: Manrope, sans-serif; font-size: 1.15rem; font-weight: 750;
    }
    .equilibrio h2 { margin-bottom:4px; font-size:1rem; }
    .busca-equipe { position:relative; width:min(100%, 15rem); }
    .busca-equipe i { position:absolute; inset-inline-start:10px; top:50%; transform:translateY(-50%); pointer-events:none; color:var(--muted); }
    .busca-equipe input { width:100%; padding-inline-start:32px; }
    .legenda-carga { display:flex; flex-wrap:wrap; gap:6px; list-style:none; padding:0; margin:0; }
    [data-carga='livre'] { --carga-ink:#166534; --carga-bg:#e6f7ec; }
    [data-carga='baixa'] { --carga-ink:#23634f; --carga-bg:#eaf7f2; }
    [data-carga='moderada'] { --carga-ink:#854d0e; --carga-bg:#fef9c3; }
    [data-carga='alta'] { --carga-ink:#9a3412; --carga-bg:#ffedd5; }
    [data-carga='critica'] { --carga-ink:#991b1b; --carga-bg:#fef2f2; }
    .legenda-carga li { background:var(--carga-bg); color:var(--carga-ink); padding:4px 9px; border-radius:8px; font-size:.78rem; }
    .legenda-carga small { display:block; margin-top:2px; }

    .loading-block {
      display: grid; place-items: center; padding: 48px 0;
    }

    .mech-list { display: flex; flex-direction: column; gap: 10px; }
    .mech-card {
      position:relative;
      display: grid;
      grid-template-columns: minmax(220px, 1.1fr) 2fr;
      gap: 16px;
      align-items: center;
      padding: 14px 16px;
      border-radius: 16px;
      border: 1px solid color-mix(in srgb,var(--carga-ink) 12%,var(--line));
      background: color-mix(in srgb,var(--carga-bg) 55%,var(--card));
    }
    .mech-card:hover,.mech-card:focus-within {
      border-color: #c5d4e2;
      border-inline-start-color:#2563eb;
      box-shadow: 0 8px 20px rgba(0,0,0,.08);
    }
    .mech-card::before { content:''; position:absolute; inset-block:8px; inset-inline-start:0; width:3px;
      border-radius:2px; background:#2563eb; opacity:0; pointer-events:none; }
    .mech-card:hover::before,.mech-card:focus-within::before { opacity:1; }
    @media (max-width: 860px) {
      .mech-card { grid-template-columns: 1fr; }
    }

    .mech-identity { display: flex; gap: 12px; align-items: center; }
    .mech-identity .avatar-carga { background:var(--carga-ink); color:#fff; flex-shrink:0; }
    .avatar {
      width: 46px; height: 46px; border-radius: 14px;
      display: grid; place-items: center;
      font-family: Manrope, sans-serif; font-weight: 800; color: #fff; letter-spacing: 0.02em;
      background: #334155;
    }
    .avatar--lg { width: 58px; height: 58px; border-radius: 16px; font-size: 1.1rem; }
    .avatar[data-tone='0'] { background: linear-gradient(145deg, #0f766e, #155e75); }
    .avatar[data-tone='1'] { background: linear-gradient(145deg, #1d4ed8, #0e7490); }
    .avatar[data-tone='2'] { background: linear-gradient(145deg, #b45309, #92400e); }
    .avatar[data-tone='3'] { background: linear-gradient(145deg, #047857, #115e59); }
    .avatar[data-tone='4'] { background: linear-gradient(145deg, #334155, #0f172a); }

    .mech-identity h3 {
      margin: 0; font-family: Manrope, sans-serif; font-size: 1.05rem; font-weight: 750;
    }
    .abrir-carga { border:0; background:none; color:inherit; font:inherit; text-align:left; padding:0; cursor:pointer; }
    .abrir-carga::after { content:''; position:absolute; inset:0; border-radius:16px; }
    .abrir-carga:focus-visible::after { outline:2px solid #2563eb; outline-offset:2px; }
    .mech-identity p { margin: 2px 0 0; color: var(--muted); font-size: 0.82rem; }

    .metrics {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 8px;
    }
    @media (max-width: 640px) {
      .metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }

    .metric {
      appearance: none; border: 1px solid #e2e8f0; background: #fff;
      border-radius: 14px; padding: 12px 10px; text-align: left; cursor: pointer;
    }
    .metric { position:relative; z-index:1; padding-inline-end:24px; }
    .metric:not(:disabled)::after { content:'→'; position:absolute; inset-inline-end:9px; top:10px; color:var(--accent); }
    .metric:focus-visible { outline:2px solid var(--accent); outline-offset:2px; }
    .metric:hover,.metric.metric--load:hover { border-color:#2563eb; box-shadow:0 8px 20px rgba(0,0,0,.08); }
    .metric:hover { background:#f8fafc; }
    .metric.metric--load { background:color-mix(in srgb,var(--carga-bg) 40%,#fff); color:var(--carga-ink); }
    .metric--load .metric-value { color:inherit; font-size:1.45rem; }
    .metric--load .metric-value small { font-size:.85rem; }
    .estado-carga { display:inline-flex; flex-wrap:wrap; align-items:center; gap:4px; padding:3px 6px;
      border-radius:6px; background:var(--carga-ink); color:#fff; font-size:.68rem; font-weight:800; text-transform:uppercase; overflow-wrap:anywhere; }
    .estado-carga i { font-size:.48rem; }
    .metric.is-zero, .metric:disabled {
      opacity: 0.55; cursor: default; transform: none;
    }
    .metric-value {
      display: block; font-family: Manrope, sans-serif; font-size: 1.35rem; font-weight: 800;
      letter-spacing: -0.03em; color: var(--ink);
    }
    .metric-label {
      display: block; margin-top: 2px; font-size: 0.72rem; text-transform: uppercase;
      letter-spacing: 0.06em; color: var(--muted); font-weight: 600;
    }

    .empty-board, .empty-list {
      display: grid; place-items: center; gap: 8px; padding: 40px 16px; color: var(--muted);
    }
    .empty-board i, .empty-list i { font-size: 1.6rem; opacity: 0.7; }

    :host ::ng-deep .carga-os-dialog.p-dialog {
      border-radius: 22px; overflow: hidden; border: none;
      box-shadow: 0 30px 80px rgba(15, 23, 42, 0.28);
    }
    :host ::ng-deep .carga-os-dialog .p-dialog-content { padding:0; overflow:hidden; }

    .sheet { display:flex; flex-direction:column; height:min(82dvh, 850px); background:#f7fafc; }
    .sheet-hero {
      flex:none;
      padding: 22px 24px 18px;
      background:
        radial-gradient(800px 200px at 90% -30%, rgba(14, 116, 144, 0.18), transparent 50%),
        linear-gradient(160deg, #0f172a, #1e293b 70%);
      color: #f8fafc;
    }
    .sheet-hero[data-tipo='EM_ANDAMENTO'] {
      background: linear-gradient(160deg, #1c1917, #78350f 120%);
    }
    .sheet-hero[data-tipo='CONCLUIDAS'] {
      background: linear-gradient(160deg, #052e2b, #065f46 120%);
    }
    .sheet-hero[data-tipo='CARGA_ATUAL'] {
      background: linear-gradient(160deg, #0c1a2e, #1e3a5f 120%);
    }
    .sheet-hero[data-tipo='ALERTA_5_DIAS'] {
      background: linear-gradient(160deg, #450a0a, #991b1b 120%);
    }
    .sheet-hero[data-tipo='SEM_ATRIBUICAO'] {
      background: linear-gradient(160deg, #0f172a, #334155 120%);
    }

    .sheet-hero-top {
      display: flex; justify-content: space-between; gap: 12px; align-items: flex-start;
    }
    .sheet-identity { display: flex; gap: 14px; align-items: center; }
    .sheet-eyebrow {
      margin: 0; text-transform: uppercase; letter-spacing: 0.12em;
      font-size: 11px; color: #94a3b8; font-weight: 600;
    }
    .sheet-identity h2 {
      margin: 4px 0; font-family: Manrope, sans-serif; font-size: 1.45rem; font-weight: 800;
    }
    .sheet-period { margin: 0; color: #cbd5e1; font-size: 0.88rem; }
    .close-btn { color: #e2e8f0 !important; }

    .sheet-stats {
      display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-top: 18px;
    }
    .sheet-stats app-list-font-scale-control { flex:none; }
    .sheet-stats app-list-font-scale-control .lfs-btn { transition:none; }
    .stat-pill {
      background: rgba(255,255,255,0.08);
      border: 1px solid rgba(255,255,255,0.12);
      border-radius: 999px;
      padding: 8px 14px;
      display: flex; gap: 8px; align-items: baseline;
    }
    .stat-pill strong { font-family: Manrope, sans-serif; font-size: 1.05rem; }
    .stat-pill span { font-size: 0.75rem; color: #94a3b8; text-transform: uppercase; letter-spacing: 0.05em; }

    .search-wrap {
      margin-left:auto; flex:1 1 250px; min-width:0;
      display: flex; align-items: center; gap: 8px;
      background: rgba(255,255,255,0.95); border-radius: 12px; padding: 0 12px;
      color: #64748b;
    }
    .search-wrap input {
      border:0; min-width:0; width:100%; font:inherit;
      background:transparent; color:#0f172a; padding:10px 0;
    }
    .search-wrap:focus-within { outline:2px solid #2563eb; outline-offset:2px; }
    .search-wrap input:focus { outline:none; }

    .sheet-body { flex:1; min-height:0; padding:16px 18px 22px; overflow:auto; scrollbar-gutter:stable; overscroll-behavior:contain; }
    .sheet-loading {
      display: flex; flex-direction: column; align-items: center; gap: 10px;
      padding: 48px 0; color: var(--muted);
    }

    .os-cards { display: flex; flex-direction: column; gap: 10px; }
    .os-cards.list-results-scaled {
      --carga-fs: var(--list-result-font-scale, 1);
    }
    .os-cards.list-results-scaled .os-id-block strong {
      font-size: calc(1.15rem * var(--carga-fs)) !important;
    }
    .os-cards.list-results-scaled .meta-label {
      font-size: calc(0.7rem * var(--carga-fs)) !important;
    }
    .os-cards.list-results-scaled .meta-value {
      font-size: calc(0.92rem * var(--carga-fs)) !important;
    }
    .os-cards.list-results-scaled .hint-open,
    .os-cards.list-results-scaled .exec {
      font-size: calc(0.85rem * var(--carga-fs)) !important;
    }
    .os-cards.list-results-scaled .p-tag {
      font-size: calc(0.75rem * var(--carga-fs)) !important;
    }
    .os-card {
      width: 100%; text-align: left; appearance: none; cursor: pointer;
      border: 1px solid #dde5ee; background: #fff; border-radius: 16px;
      padding: 14px 16px; transition: border-color .15s ease, box-shadow .15s ease;
    }
    .os-card:hover {
      border-color: #67e8f9;
      box-shadow: 0 12px 28px rgba(15, 23, 42, 0.08);
    }
    .os-card-main {
      display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 12px;
    }
    .os-id-block { display: flex; align-items: center; gap: 10px; }
    .os-badge {
      font-size: 10px; font-weight: 700; letter-spacing: 0.08em;
      background: #ecfeff; color: #0e7490; border-radius: 999px; padding: 4px 8px;
    }
    .os-id-block strong {
      font-family: Manrope, sans-serif; font-size: 1.15rem; letter-spacing: -0.02em;
    }

    .os-card-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10px 14px;
    }
    @media (max-width: 720px) {
      .os-card-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .search-wrap { margin-left: 0; width: 100%; }
    }
    .meta-label {
      display: block; font-size: 0.7rem; text-transform: uppercase; letter-spacing: 0.06em;
      color: #94a3b8; font-weight: 600; margin-bottom: 2px;
    }
    .meta-value { display: block; color: #0f172a; font-size: 0.92rem; font-weight: 500; }
    .meta-value.mono { font-variant-numeric: tabular-nums; letter-spacing: 0.01em; }

    .os-card-foot {
      display: flex; justify-content: space-between; align-items: center;
      margin-top: 12px; padding-top: 10px; border-top: 1px solid #eef2f7;
      gap: 10px; flex-wrap: wrap;
    }
    .hint-open {
      color: var(--accent); font-weight: 600; font-size: 0.85rem;
      display: inline-flex; align-items: center; gap: 6px;
    }
    .exec { color: var(--muted); font-size: 0.8rem; }
  `]
})
export class OsCargaMecanicosComponent implements OnInit {
  private api = inject(OSService);
  private auth = inject(AuthService);
  readonly listFontScale = inject(ListFontScaleService);
  private router = inject(Router);
  private messages = inject(MessageService);

  periodo: 'DIA' | 'SEMANA' | 'MES' = 'DIA';
  periodos = [
    { label: 'Diário', value: 'DIA' },
    { label: 'Semanal', value: 'SEMANA' },
    { label: 'Mensal', value: 'MES' }
  ];
  dashboard: OSCargaDashboard | null = null;
  buscaMecanico = '';
  equipe: (OSCargaMecanico & { faixa: typeof faixasCarga[number] })[] = [];
  equipeVisivel = this.equipe;
  semCarga = 0;
  totalConcluidas = 0;
  cargaMedia = '';
  distribuicao: (typeof faixasCarga[number] & { quantidade: number })[] = [];
  diagnosticoCarga = '';
  sobrecarregados = 0;
  apenasLivres = false;
  loading = false;

  get estadoFila(): 'critico' | 'atencao' | 'regular' {
    if (this.dashboard?.totalAlertaSemAtribuicao5Dias) return 'critico';
    return this.dashboard?.totalSemAtribuicao ? 'atencao' : 'regular';
  }

  get rotuloConcluidas(): string {
    const periodo = this.dashboard?.periodo;
    return periodo === 'SEMANA' ? 'Concluídas na semana' : periodo === 'MES' ? 'Concluídas no mês' : 'Concluídas hoje';
  }

  filtrarEquipe(busca: string): void {
    this.buscaMecanico = busca;
    const termo = normalizarNome(busca);
    this.equipeVisivel = this.equipe.filter(row =>
      (!this.apenasLivres || row.cargaAtual === 0) && normalizarNome(row.mecanicoNome).includes(termo));
  }

  mostrarLivres(titulo: HTMLElement): void {
    this.apenasLivres = !this.apenasLivres;
    if (this.apenasLivres) this.buscaMecanico = '';
    this.filtrarEquipe(this.buscaMecanico);
    if (this.apenasLivres) titulo.focus();
  }

  showModal = false;
  loadingModal = false;
  mecanicoSelecionado: OSCargaMecanico | null = null;
  tipoSelecionado: TipoCarga = 'ATRIBUIDAS';
  osLista: OS[] = [];
  filtroModal = '';
  private consultaModal?: Subscription;

  get labelPeriodo(): string {
    return this.periodos.find(p => p.value === this.periodo)?.label || this.periodo;
  }

  get isTipoMecanico(): boolean {
    return !!this.mecanicoSelecionado && this.tipoSelecionado !== 'CARGA_ATUAL';
  }

  get tituloModal(): string {
    if (this.mecanicoSelecionado?.mecanicoNome) return this.mecanicoSelecionado.mecanicoNome;
    if (this.tipoSelecionado === 'ALERTA_5_DIAS') return 'Fila de alerta';
    if (this.tipoSelecionado === 'SEM_ATRIBUICAO') return 'Aguardando distribuição';
    if (this.tipoSelecionado === 'EM_ANDAMENTO') return 'OS em andamento';
    if (this.tipoSelecionado === 'CONCLUIDAS') return 'OS concluídas pela equipe';
    return 'Ordens de serviço';
  }

  get metaDataLabel(): string {
    switch (this.tipoSelecionado) {
      case 'CONCLUIDAS': return 'Conclusão / fechamento';
      case 'ALERTA_5_DIAS': return 'Dias sem mecânico';
      case 'SEM_ATRIBUICAO': return 'Abertura';
      case 'CARGA_ATUAL': return 'Atribuída em';
      case 'EM_ANDAMENTO': return 'Atribuída em';
      default: return 'Atribuída em';
    }
  }

  get osFiltradas(): OS[] {
    const q = this.filtroModal.trim().toLowerCase();
    if (!q) return this.osLista;
    return this.osLista.filter(os => {
      const blob = [
        this.formatOsLabel(os),
        os.clienteNome,
        os.partNumber,
        os.serialNumber,
        os.tipoServico,
        os.tipoServicoObj?.nome,
        os.statusOperacional
      ].map(v => (v || '').toString().toLowerCase()).join(' ');
      return blob.includes(q);
    });
  }

  get resumoStatus(): { execucao: number; pausada: number } | null {
    if (!this.osLista.length) return null;
    return {
      execucao: this.osLista.filter(o => (o.statusOperacional || '').toUpperCase() === 'EM_EXECUCAO').length,
      pausada: this.osLista.filter(o => (o.statusOperacional || '').toUpperCase() === 'PAUSADA').length
    };
  }

  ngOnInit(): void {
    if (!['ADMIN', 'ADMINISTRADOR', 'COORDENADOR', 'DIRETOR'].includes(this.auth.getCurrentUser()?.perfil?.codigo?.toUpperCase() || '')) {
      this.messages.add({
        severity: 'warn',
        summary: 'Acesso',
        detail: 'Somente Coordenador, Administrador ou Diretor acessam este painel.'
      });
      this.router.navigate(['/os']);
      return;
    }
    this.carregar();
  }

  carregar(): void {
    this.loading = true;
    this.api.dashboardCarga(this.periodo).subscribe({
      next: (d) => {
        this.dashboard = d;
        this.equipe = [...d.mecanicos]
          .sort((a, b) => a.cargaAtual - b.cargaAtual || a.mecanicoNome.localeCompare(b.mecanicoNome, 'pt-BR'))
          .map(row => ({ ...row, faixa: faixasCarga.find(faixa => row.cargaAtual <= faixa.max) ?? faixasCarga[faixasCarga.length - 1] }));
        this.semCarga = this.equipe.filter(row => row.cargaAtual === 0).length;
        this.totalConcluidas = this.equipe.reduce((total, row) => total + row.concluidasPeriodo, 0);
        const cargaTotal = this.equipe.reduce((total, row) => total + row.cargaAtual, 0);
        const media = this.equipe.length ? cargaTotal / this.equipe.length : 0;
        this.cargaMedia = formatoMedia.format(media);
        this.sobrecarregados = this.equipe.filter(row => row.faixa.nivel === 'critica').length;
        const acimaDaMedia = this.equipe.filter(row => row.cargaAtual > media).length;
        this.diagnosticoCarga = this.sobrecarregados
          ? `${this.sobrecarregados} ${this.sobrecarregados === 1 ? 'mecânico com' : 'mecânicos com'} 13 ou mais OS abertas`
          : acimaDaMedia
            ? `${acimaDaMedia} ${acimaDaMedia === 1 ? 'mecânico' : 'mecânicos'} acima da média`
            : cargaTotal ? 'Mesmo volume de OS para toda a equipe' : 'Equipe totalmente disponível';
        this.distribuicao = faixasCarga.map(faixa => ({
          ...faixa, quantidade: this.equipe.filter(row => row.faixa === faixa).length
        }));
        this.filtrarEquipe(this.buscaMecanico);
        this.loading = false;
      },
      error: (err) => {
        this.loading = false;
        this.messages.add({
          severity: 'error',
          summary: 'Erro',
          detail: err?.error?.message || 'Falha ao carregar carga de mecânicos.'
        });
      }
    });
  }

  abrirLista(row: OSCargaMecanico, tipo: Exclude<TipoCarga, 'ALERTA_5_DIAS' | 'SEM_ATRIBUICAO'>): void {
    if (!row.mecanicoId) return;
    this.abrirDetalhes(tipo, this.api.listarOsCargaMecanico(row.mecanicoId, this.periodo, tipo), row);
  }

  abrirCargaEquipe(tipo: 'EM_ANDAMENTO' | 'CONCLUIDAS'): void {
    this.abrirDetalhes(tipo, this.api.listarOsCargaEquipe(this.periodo, tipo));
  }

  abrirFila(tipo: 'ALERTA_5_DIAS' | 'SEM_ATRIBUICAO'): void {
    const count = tipo === 'ALERTA_5_DIAS'
      ? this.dashboard?.totalAlertaSemAtribuicao5Dias
      : this.dashboard?.totalSemAtribuicao;
    if (!count) return;

    this.abrirDetalhes(tipo, tipo === 'ALERTA_5_DIAS'
      ? this.api.listarAlertaSemAtribuicaoOs()
      : this.api.listarSemAtribuicaoOs());
  }

  private abrirDetalhes(tipo: TipoCarga, consulta: Observable<OS[]>, mecanico: OSCargaMecanico | null = null): void {
    this.consultaModal?.unsubscribe();
    this.mecanicoSelecionado = mecanico;
    this.tipoSelecionado = tipo;
    this.filtroModal = '';
    this.showModal = true;
    this.loadingModal = true;
    this.osLista = [];

    this.consultaModal = consulta.subscribe({
      next: (list) => {
        this.osLista = list || [];
        this.loadingModal = false;
      },
      error: (err) => {
        this.loadingModal = false;
        this.messages.add({
          severity: 'error',
          summary: 'Erro',
          detail: err?.error?.message || 'Falha ao carregar a lista de OS.'
        });
      }
    });
  }

  fecharModal(): void {
    this.consultaModal?.unsubscribe();
    this.showModal = false;
    this.mecanicoSelecionado = null;
    this.osLista = [];
    this.filtroModal = '';
  }

  /** Abre a tela da OS (modal de edição na lista). */
  abrirOs(os: OS): void {
    const id = os?.id;
    if (id == null) {
      this.messages.add({ severity: 'warn', summary: 'OS', detail: 'Identificador da OS não encontrado.' });
      return;
    }
    this.fecharModal();
    this.router.navigate(['/os'], { queryParams: { editId: String(id) } });
  }

  trackOs(_index: number, os: OS): number | string {
    return os.id ?? os.idOs ?? _index;
  }

  iniciais(nome?: string | null): string {
    const parts = (nome || '?').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '?';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  toneFor(nome?: string | null): number {
    const s = nome || '';
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (h + s.charCodeAt(i) * (i + 1)) % 5;
    return h;
  }

  labelTipo(tipo: TipoCarga): string {
    switch (tipo) {
      case 'EM_ANDAMENTO': return this.mecanicoSelecionado ? 'Em execução no período' : 'Execução atual';
      case 'CONCLUIDAS': return 'Concluídas no período';
      case 'CARGA_ATUAL': return 'Carga atual (OS abertas)';
      case 'ALERTA_5_DIAS': return 'Sem atribuição > 5 dias';
      case 'SEM_ATRIBUICAO': return 'Aguardando distribuição';
      default: return 'Atribuídas no período';
    }
  }

  formatOsLabel(os: OS): string {
    // Mesmo padrão da lista de OS: BEL-{id}/{ano} (usa PK, não idOs legado)
    const yearSource = os.dtAbertura || (os as any).dataAbertura || '';
    let yearStr = '';
    if (yearSource) {
      const s = String(yearSource);
      yearStr = s.includes('-') ? s.split('-')[0] : s.substring(0, 4);
    } else {
      yearStr = String(new Date().getFullYear());
    }
    if (os.id != null) return `BEL-${os.id}/${yearStr}`;
    if (os.idOs != null) return `BEL-${os.idOs}/${yearStr}`;
    return '—';
  }

  labelExecucao(status?: string | null): string {
    switch ((status || '').toUpperCase()) {
      case 'EM_ANDAMENTO': return 'Em andamento';
      case 'PAUSADA': return 'Pausada';
      case 'FINALIZADA': return 'Finalizada';
      default: return 'Não iniciada';
    }
  }

  labelExecucaoDetalhe(status?: string | null): string {
    switch ((status || '').toUpperCase()) {
      case 'EM_ANDAMENTO': return 'Execução em andamento';
      case 'PAUSADA': return 'Execução pausada';
      case 'FINALIZADA': return 'Execução finalizada';
      default: return 'Aguardando início da execução';
    }
  }

  formatPeriodoCurto(value?: string | null): string {
    if (!value) return '—';
    const raw = value.trim();
    let d: Date;
    if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
      const [y, m, day] = raw.slice(0, 10).split('-').map(Number);
      d = new Date(y, m - 1, day);
    } else {
      d = new Date(raw);
    }
    if (Number.isNaN(d.getTime())) return value;
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  }

  formatDateBr(value?: string | null): string {
    if (!value) return '—';
    const raw = String(value).trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
      const [y, m, day] = raw.slice(0, 10).split('-').map(Number);
      return `${String(day).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
    }
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return value;
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  }

  formatDateTimeBr(value?: string | null): string {
    if (!value) return '—';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return value;
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    const hh = String(d.getHours()).padStart(2, '0');
    const mi = String(d.getMinutes()).padStart(2, '0');
    return `${dd}/${mm}/${yyyy} ${hh}:${mi}`;
  }

  metaDataValue(os: OS): string {
    if (this.tipoSelecionado === 'CONCLUIDAS') {
      return this.formatDateBr(os.dataFechamento || os.dataConclusaoServ);
    }
    if (this.tipoSelecionado === 'ALERTA_5_DIAS') {
      const dias = os.diasSemAtribuicao;
      if (dias != null) return `${dias} dia(s)`;
      return this.formatDateBr(os.dtAbertura);
    }
    if (this.tipoSelecionado === 'SEM_ATRIBUICAO') {
      return this.formatDateBr(os.dtAbertura);
    }
    return this.formatDateTimeBr(os.mecanicoAtribuidoEm);
  }

  labelStatus(status?: string | null): string {
    switch ((status || '').toUpperCase()) {
      case 'ATRIBUIDA': return 'Atribuída';
      case 'EM_EXECUCAO': return 'Em execução';
      case 'PAUSADA': return 'Pausada';
      case 'CONCLUIDA': return 'Concluída';
      case 'FECHADA': return 'Fechada';
      case 'CANCELADA': return 'Cancelada';
      default: return 'Aguardando';
    }
  }

  severityStatus(status?: string | null): 'success' | 'info' | 'warning' | 'danger' | 'secondary' | 'contrast' {
    switch ((status || '').toUpperCase()) {
      case 'ATRIBUIDA': return 'info';
      case 'EM_EXECUCAO': return 'info';
      case 'PAUSADA': return 'warning';
      case 'CONCLUIDA': return 'success';
      case 'FECHADA': return 'secondary';
      case 'CANCELADA': return 'danger';
      default: return 'warning';
    }
  }
}
