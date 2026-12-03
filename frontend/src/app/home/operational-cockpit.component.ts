import { CommonModule } from '@angular/common';
import { Component, DestroyRef, inject, Input } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, exhaustMap, of, switchMap, timeout, timer } from 'rxjs';
import { OS_FLUXO_FUNCIONALIDADE } from '../auth/fluxo-os.guard';
import { AuthService } from '../auth/auth.service';
import { passesPermissaoRota } from '../auth/permissao.util';
import { ConformidadePainelItem } from '../core/conformidade-sgq.service';
import { coerceMoneyCurrency, MoneyCurrency } from '../core/locale/locale-region.config';
import { OS, OsPainelResumo } from '../core/os.service';
import { Page, PropostaComercial, PropostaComercialService } from '../core/proposta-comercial.service';
import { OsFluxoPermissaoService } from '../os/fluxo/os-fluxo-permissao.service';
import { FluxoAberto, FluxoDashboard, FluxoEstacaoGestao, FluxoEtapaMetrica, FluxoEvento, OsFluxoService } from '../os/fluxo/os-fluxo.service';
import { projectCompletions, projectStageRisks } from './cockpit-projections';

interface HangarBay {
  id: string;
  name: string;
  sector: string;
  metrics: FluxoEtapaMetrica[];
  running: number;
  queue: number;
  delayed: number;
}

@Component({
  standalone: true,
  selector: 'app-operational-cockpit',
  imports: [CommonModule, RouterLink],
  templateUrl: './operational-cockpit.component.html',
  styleUrl: './operational-cockpit.component.scss',
})
export class OperationalCockpitComponent {
  @Input() osResumo: OsPainelResumo | null = null;
  @Input() alertas: ConformidadePainelItem[] | null = null;
  @Input() recentOs: OS[] = [];
  @Input() podeVerQualidade = false;
  @Input() carregandoResumo = true;

  modo: 'operacao' | 'qualidade' | 'financeiro' | 'executivo' = 'operacao';
  fluxo: FluxoDashboard | null = null;
  podeVerFluxo = false;
  carregandoFluxo = true;
  fluxoDesatualizado = false;
  osPorEtapa = new Map<number, FluxoAberto[]>();
  estacoes: FluxoEstacaoGestao[] = [];
  boxes: HangarBay[] = [];
  boxSelecionado: HangarBay | null = null;
  boxSelecionadoId: string | null = null;
  rotacao = -12;
  sinais24h: { etapa: string; leituras: number; rejeicoes: number; variacaoCiclo: number | null }[] = [];
  analiseAberta = false;
  previsao: ReturnType<typeof projectCompletions> = null;
  riscosPrevistos: ReturnType<typeof projectStageRisks> = [];
  mecanicosVinculados = 0;
  financeiro: Page<PropostaComercial> | null = null;
  carregandoFinanceiro = false;
  totaisFinanceiros: { moeda: MoneyCurrency; aprovadas: number; enviadas: number }[] = [];
  propostasSemValor = 0;

  private readonly destroyRef = inject(DestroyRef);
  private readonly auth = inject(AuthService);
  private readonly permissao = inject(OsFluxoPermissaoService);
  private readonly fluxoService = inject(OsFluxoService);
  private readonly propostas = inject(PropostaComercialService);
  readonly podeVerFinanceiro = passesPermissaoRota(this.auth.getCurrentUser(), {
    funcionalidadesAny: ['propostas-comerciais'],
  });

  constructor() {
    this.permissao.ensureLoaded().pipe(
      switchMap(codigos => codigos.has(OS_FLUXO_FUNCIONALIDADE.PAINEL) && codigos.has(OS_FLUXO_FUNCIONALIDADE.ESTACOES)
        ? this.fluxoService.gestaoEstacoes().pipe(timeout(12_000), catchError(() => of(null)))
        : of(null)),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(gestao => {
      this.estacoes = gestao?.estacoes ?? [];
      this.atualizarHangar();
    });

    this.permissao.ensureLoaded().pipe(
      switchMap(codigos => {
        this.podeVerFluxo = codigos.has(OS_FLUXO_FUNCIONALIDADE.PAINEL);
        return this.podeVerFluxo
          ? timer(0, 60_000).pipe(exhaustMap(() => this.fluxoService.dashboard().pipe(
            timeout(12_000),
            catchError(() => of(null)),
          )))
          : of(null);
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(fluxo => {
      this.carregandoFluxo = false;
      this.fluxoDesatualizado = this.podeVerFluxo && fluxo === null;
      if (fluxo) {
        this.fluxo = fluxo;
        const porEtapa = new Map<number, FluxoAberto[]>();
        for (const item of fluxo.abertos) {
          if (!item.etapa || item.tipo !== 'EM_ETAPA') continue;
          const itens = porEtapa.get(item.etapa.id) ?? [];
          if (itens.length < 3) itens.push(item);
          porEtapa.set(item.etapa.id, itens);
        }
        this.osPorEtapa = porEtapa;
        this.mecanicosVinculados = new Set(fluxo.abertos.flatMap(item =>
          item.os.mecanicoResponsavelId == null ? [] : [item.os.mecanicoResponsavelId],
        )).size;
        this.previsao = projectCompletions(fluxo);
        this.riscosPrevistos = projectStageRisks(fluxo);
        const fim = Date.parse(fluxo.geradoEm);
        const porEtapa24h = new Map<string, { etapa: string; leituras: number; rejeicoes: number; tempos: number[]; etapaId?: number | null }>();
        const entradas = new Map<string, number>();
        const registros = fluxo.ultimosEventos.map(evento => ({ evento, horario: Date.parse(evento.ocorridoEm) }))
          .filter(({ horario }) => horario >= fim - 86_400_000 && horario <= fim)
          .sort((a, b) => a.horario - b.horario);
        for (const { evento, horario } of registros) {
          if (!evento.etapaNome) continue;
          const sinal = porEtapa24h.get(evento.etapaNome) ?? { etapa: evento.etapaNome, leituras: 0, rejeicoes: 0, tempos: [], etapaId: evento.etapaId };
          sinal.leituras++;
          if (!evento.sucesso) sinal.rejeicoes++;
          porEtapa24h.set(evento.etapaNome, sinal);
          if (!evento.sucesso || evento.osId == null || evento.etapaId == null) continue;
          const chave = `${evento.osId}:${evento.etapaId}`;
          if (evento.acao === 'ENTRADA') entradas.set(chave, horario);
          if (evento.acao === 'SAIDA') {
            const inicio = entradas.get(chave);
            if (inicio != null) sinal.tempos.push((horario - inicio) / 1000);
            entradas.delete(chave);
          }
        }
        this.sinais24h = [...porEtapa24h.values()]
          .sort((a, b) => b.rejeicoes - a.rejeicoes || b.leituras - a.leituras)
          .slice(0, 4)
          .map(({ etapa, leituras, rejeicoes, tempos, etapaId }) => {
            const historico = fluxo.etapas.find(metrica => metrica.etapa.id === etapaId)?.mediaSeg;
            const media = tempos.reduce((total, tempo) => total + tempo, 0) / tempos.length;
            return { etapa, leituras, rejeicoes, variacaoCiclo: historico && tempos.length >= 3 ? Math.round((media / historico - 1) * 100) : null };
          });
        this.atualizarHangar();
      }
    });
  }

  selecionarBox(box: HangarBay): void {
    this.boxSelecionadoId = box.id;
    this.boxSelecionado = box;
  }

  girarHangar(delta: number): void {
    this.rotacao = Math.min(28, Math.max(-28, this.rotacao + delta));
  }

  get alertasCriticos(): number | null {
    return this.alertas?.filter(alerta => /^(CR[IÍ]TICA|CR[IÍ]TICO)$/i.test(alerta.severidade ?? '')).length ?? null;
  }

  abrirFinanceiro(): void {
    if (!this.podeVerFinanceiro) return;
    this.modo = 'financeiro';
    if (!this.financeiro) this.atualizarFinanceiro();
  }

  atualizarFinanceiro(): void {
    if (!this.podeVerFinanceiro || this.carregandoFinanceiro) return;
    this.carregandoFinanceiro = true;
    this.propostas.list({ page: 0, size: 100, sort: 'createdAt,desc' }).pipe(
      timeout(12_000),
      catchError(() => of(null)),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(pagina => {
      this.carregandoFinanceiro = false;
      this.financeiro = pagina;
      const totais = new Map<MoneyCurrency, { moeda: MoneyCurrency; aprovadas: number; enviadas: number }>();
      this.propostasSemValor = 0;
      for (const proposta of pagina?.content ?? []) {
        const status = proposta.status;
        if (status !== 'APROVADA' && status !== 'ENVIADA') continue;
        const moeda = coerceMoneyCurrency(proposta.moedaProposta);
        const valor = { BRL: proposta.totalGeralBrl, USD: proposta.totalGeralUsd, EUR: proposta.totalGeralEur }[moeda];
        if (valor == null || !Number.isFinite(valor)) {
          this.propostasSemValor++;
          continue;
        }
        const total = totais.get(moeda) ?? { moeda, aprovadas: 0, enviadas: 0 };
        if (status === 'APROVADA') total.aprovadas += valor;
        else total.enviadas += valor;
        totais.set(moeda, total);
      }
      this.totaisFinanceiros = [...totais.values()];
    });
  }

  private atualizarHangar(): void {
    if (!this.fluxo) return;
    const etapas = this.fluxo.etapas;
    const tiles = this.estacoes.length
      ? this.estacoes.map(estacao => ({
        id: estacao.codigo,
        name: estacao.nome,
        sector: estacao.setor || 'Estação',
        metrics: etapas.filter(metric => estacao.etapaIds?.length
          ? estacao.etapaIds.includes(metric.etapa.id)
          : estacao.etapas.includes(metric.etapa.nome)),
      }))
      : etapas.map(metric => ({
        id: String(metric.etapa.id),
        name: metric.etapa.nome,
        sector: metric.etapa.setor || 'Etapa',
        metrics: [metric],
      }));
    this.boxes = tiles.map(box => ({
      ...box,
      running: box.metrics.reduce((sum, metric) => sum + metric.emAndamento, 0),
      queue: box.metrics.reduce((sum, metric) => sum + metric.aguardando, 0),
      delayed: box.metrics.reduce((sum, metric) => sum + metric.estouradosAbertos, 0),
    }));
    this.boxSelecionado = this.boxes.find(box => box.id === this.boxSelecionadoId) ?? null;
  }

  get desvios(): number | null {
    return this.fluxo?.etapas.reduce((total, etapa) => total + etapa.estouradosAbertos, 0) ?? null;
  }

  get status(): { texto: string; nivel: string } {
    if (this.alertasCriticos) {
      return { texto: 'Intervenção necessária', nivel: 'critico' };
    }
    if ((this.desvios ?? 0) > 0 || (this.osResumo?.prioridadeAog ?? 0) > 0 || this.alertas?.length) {
      return { texto: 'Atenção operacional', nivel: 'atencao' };
    }
    if (this.carregandoResumo || this.carregandoFluxo) return { texto: 'Atualizando operação', nivel: 'neutro' };
    if (this.fluxo && !this.fluxoDesatualizado && this.osResumo && this.alertas) {
      return { texto: 'Operação normal nos indicadores monitorados', nivel: 'normal' };
    }
    return { texto: 'Monitoramento parcial', nivel: 'neutro' };
  }

  get eventos(): FluxoEvento[] {
    return this.fluxo?.ultimosEventos.slice(0, 8) ?? [];
  }

  get mensagemFluxo(): string {
    if (this.carregandoFluxo) return 'Carregando os dados do fluxo de OS…';
    if (!this.podeVerFluxo) return 'Esta visão requer acesso ao painel do fluxo de OS.';
    return 'O fluxo de OS está temporariamente indisponível.';
  }

  nomeEvento(evento: FluxoEvento): string {
    if (!evento.sucesso) return 'Registro não concluído';
    if (evento.acao === 'ENTRADA') return 'Entrada na etapa';
    if (evento.acao === 'SAIDA') return 'Saída da etapa';
    return evento.acao.replaceAll('_', ' ');
  }
}
