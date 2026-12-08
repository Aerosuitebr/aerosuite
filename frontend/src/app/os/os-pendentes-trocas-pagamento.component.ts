import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { MessageService } from 'primeng/api';
import { OSService, OSPendenteTrocaPagamento } from '../core/os.service';
import { TranslationService } from '../core/translation.service';

type FiltroPagamento = 'pendente' | 'confirmado' | 'todos';
type OrdemPagamento = 'mais-antigas' | 'mais-recentes' | 'maior-valor' | 'menor-valor';
const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const normalizar = (texto: string) => texto.normalize('NFD').replace(/\p{M}/gu, '').trim().toLocaleLowerCase('pt-BR');

export function resumirPendencias(rows: OSPendenteTrocaPagamento[]) {
  const clientes = new Set<string>();
  const resumo = rows.reduce((resumo, row) => {
    if (row.itensPendentesPagamento <= 0) return resumo;
    const cliente = normalizar(row.clienteNome ?? '');
    if (cliente) clientes.add(cliente);
    resumo.ordens++;
    resumo.itens += row.itensPendentesPagamento;
    resumo.semValor += row.itensPendentesSemValor ?? (row.valorPendente == null ? row.itensPendentesPagamento : 0);
    resumo.centavos += Math.round((row.valorPendente ?? 0) * 100);
    return resumo;
  }, { ordens: 0, itens: 0, semValor: 0, centavos: 0 });
  return { ...resumo, clientes: clientes.size };
}

function compararValores(a: number | null | undefined, b: number | null | undefined, crescente: boolean) {
  if (a == null) return b == null ? 0 : 1;
  if (b == null) return -1;
  return crescente ? a - b : b - a;
}

export function filtrarPagamentos(rows: OSPendenteTrocaPagamento[], filtro: FiltroPagamento, busca: string,
  ordem: OrdemPagamento = 'mais-antigas') {
  const termos = normalizar(busca).split(/\s+/).filter(Boolean);
  const porValor = ordem === 'maior-valor' || ordem === 'menor-valor';
  const recentes = ordem === 'mais-recentes';
  return rows.filter(row => {
    const pendente = row.itensPendentesPagamento > 0;
    if ((filtro === 'pendente' && !pendente) || (filtro === 'confirmado' && pendente)) return false;
    const numero = row.idOs ?? row.id;
    const dados = normalizar([row.clienteNome, row.numOsOriginal, row.id, numero, '#' + numero, 'OS-' + numero].join(' '));
    return termos.every(termo => dados.includes(termo));
  }).sort((a, b) => {
    const pendencia = Number(b.itensPendentesPagamento > 0) - Number(a.itensPendentesPagamento > 0);
    const idade = compararValores(a.diasPendencia, b.diasPendencia, recentes);
    const valor = compararValores(a.valorPendente, b.valorPendente, ordem === 'menor-valor');
    const desempate = ordem === 'mais-antigas' ? a.id - b.id : b.id - a.id;
    return pendencia || (porValor ? valor || idade : idade || valor) || desempate;
  });
}

export function faixaPendencia(dias: number | null | undefined) {
  if (dias == null) return 'sem-data';
  if (dias >= 7) return 'critica';
  if (dias >= 3) return 'atencao';
  return 'recente';
}

@Component({
  selector: 'app-os-pendentes-trocas-pagamento',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, ButtonModule],
  styleUrl: './os-pendentes-trocas-pagamento.component.scss',
  template: `
    <div class="pagamentos">
      <nav class="caminho" aria-label="Localização">
        <a routerLink="/os">Ordens de serviço</a>
        <i class="pi pi-chevron-right" aria-hidden="true"></i>
        <a routerLink="/os/consulta-trocas-eventuais">Troca eventual</a>
        <i class="pi pi-chevron-right" aria-hidden="true"></i>
        <span aria-current="page">Pendências de pagamento</span>
      </nav>

      <header class="cabecalho">
        <div>
          <h1>Pendências de pagamento</h1>
          <p *ngIf="!carregando && !erro">{{ resumo.ordens }} OS aguardando pagamento</p>
        </div>
        <a routerLink="/os" class="voltar"><i class="pi pi-arrow-left" aria-hidden="true"></i> Voltar para OS</a>
      </header>

      <div class="estado" role="status" *ngIf="carregando">
        <i class="pi pi-spin pi-spinner" aria-hidden="true"></i> Carregando pagamentos…
      </div>
      <div class="estado estado-erro" role="alert" *ngIf="erro">
        <i class="pi pi-exclamation-circle" aria-hidden="true"></i>
        <h2>Não foi possível carregar os pagamentos</h2>
        <button pButton type="button" class="p-button-outlined" label="Tentar novamente" (click)="carregar()"></button>
      </div>

      <ng-container *ngIf="!carregando && !erro">
        <dl class="metricas" aria-label="Resumo de pendências">
          <div class="metrica metrica-os">
            <dt><i class="pi pi-folder-open" aria-hidden="true"></i> OS pendentes</dt>
            <dd>{{ resumo.ordens }}</dd>
          </div>
          <div class="metrica metrica-itens">
            <dt><i class="pi pi-clock" aria-hidden="true"></i> Itens pendentes</dt>
            <dd>{{ resumo.itens }}</dd>
          </div>
          <div class="metrica metrica-valor">
            <dt><i class="pi pi-wallet" aria-hidden="true"></i> Valor pendente</dt>
            <dd>{{ resumo.itens && resumo.semValor === resumo.itens ? '—' : dinheiro(resumo.centavos / 100) }}
              <small *ngIf="resumo.semValor">
                {{ resumo.semValor }} {{ resumo.semValor === 1 ? 'item sem valor informado' : 'itens sem valor informado' }}
              </small>
            </dd>
          </div>
        </dl>

        <section class="fila" aria-labelledby="titulo-fila">
          <div class="fila-topo">
            <div>
              <h2 id="titulo-fila">Ordens de serviço</h2>
              <p>{{ resumo.clientes }} {{ resumo.clientes === 1 ? 'cliente com pendência' : 'clientes com pendências' }}</p>
            </div>
            <div class="controles">
              <div class="busca">
                <label class="sr-only" for="busca-pagamento">Buscar por OS, cliente ou código original</label>
                <i class="pi pi-search" aria-hidden="true"></i>
                <input id="busca-pagamento" type="search" placeholder="Buscar OS, cliente ou código" [ngModel]="busca"
                  (ngModelChange)="busca = $event; atualizarResultados()">
              </div>
              <div class="ordenacao">
                <label for="ordem-pagamento">Ordenar por</label>
                <select id="ordem-pagamento" [ngModel]="ordem" (ngModelChange)="ordem = $event; atualizarResultados()">
                  <option value="mais-antigas">Mais antigas</option>
                  <option value="mais-recentes">Mais recentes</option>
                  <option value="maior-valor">Maior valor</option>
                  <option value="menor-valor">Menor valor</option>
                </select>
              </div>
            </div>
          </div>

          <div class="filtros" role="group" aria-label="Situação do pagamento">
            <button *ngFor="let opcao of filtros" type="button" [attr.aria-pressed]="filtro === opcao.id"
              (click)="filtro = opcao.id; atualizarResultados()">{{ opcao.nome }}</button>
          </div>

          <ul class="ordens" *ngIf="resultados.length; else vazio">
            <li *ngFor="let os of paginaVisivel; trackBy: identificar">
              <a class="ordem" [class.critica]="os.itensPendentesPagamento && faixa(os.diasPendencia) === 'critica'"
                [routerLink]="['/os']" [queryParams]="{editId: os.id}"
                [attr.aria-label]="'Abrir OS ' + (os.idOs ?? os.id)"
                [attr.aria-describedby]="(os.itensPendentesPagamento ? 'prazo-pagamento-' + os.id + ' ' : '') + 'situacao-pagamento-' + os.id">
                <span class="identificacao">
                  <strong>OS #{{ os.idOs ?? os.id }}</strong>
                  <span class="cliente">{{ os.clienteNome || 'Cliente não informado' }}</span>
                  <small *ngIf="os.numOsOriginal">Código original {{ os.numOsOriginal }}</small>
                </span>
                <span class="situacao" [id]="'situacao-pagamento-' + os.id">
                  <ng-container *ngIf="os.itensPendentesPagamento; else confirmados">
                    <span class="total-ordem" *ngIf="os.valorPendente != null; else semValor">
                      <strong>{{ dinheiro(os.valorPendente) }}</strong> pendente
                    </span>
                    <ng-template #semValor><span class="sem-valor">Valor pendente não informado</span></ng-template>
                    <span class="estado-ordem">
                      <span class="badge">Aguardando pagamento</span>
                      <small>{{ os.itensPendentesPagamento }} {{ os.itensPendentesPagamento === 1 ? 'item' : 'itens' }}</small>
                    </span>
                    <small *ngIf="os.itensPendentesSemValor && os.valorPendente != null">
                      {{ os.itensPendentesSemValor }} {{ os.itensPendentesSemValor === 1 ? 'item sem valor' : 'itens sem valor' }}
                    </small>
                  </ng-container>
                  <ng-template #confirmados>
                    <span class="badge confirmado"><i class="pi pi-check-circle" aria-hidden="true"></i> Pagamento confirmado</span>
                    <small>{{ os.itensConfirmados }} {{ os.itensConfirmados === 1 ? 'item confirmado' : 'itens confirmados' }}</small>
                  </ng-template>
                </span>
                <span *ngIf="os.itensPendentesPagamento" class="prazo" [ngClass]="faixa(os.diasPendencia)"
                  [id]="'prazo-pagamento-' + os.id">
                  <span class="prazo-ponto" aria-hidden="true"></span>{{ idade(os.diasPendencia) }}
                </span>
                <span class="detalhes">Abrir OS <i class="pi pi-arrow-right" aria-hidden="true"></i></span>
              </a>
            </li>
          </ul>

          <ng-template #vazio>
            <div class="estado">
              <i [class]="!busca.trim() && filtro === 'pendente' ? 'pi pi-check-circle' : 'pi pi-inbox'" aria-hidden="true"></i>
              <ng-container *ngIf="busca.trim(); else semBusca">
                <h3>Nenhuma OS encontrada</h3>
                <p>Tente outro número de OS, código ou nome de cliente.</p>
                <button pButton type="button" class="p-button-outlined" label="Limpar busca" (click)="busca = ''; atualizarResultados()"></button>
              </ng-container>
              <ng-template #semBusca>
                <h3>{{ filtro === 'pendente' ? 'Nenhuma pendência de pagamento' : filtro === 'confirmado' ? 'Nenhum pagamento confirmado' : 'Nenhuma troca eventual' }}</h3>
                <p *ngIf="filtro === 'pendente'">Nenhum item de troca eventual está aguardando confirmação de pagamento.</p>
                <a *ngIf="!rows.length" routerLink="/os">Voltar para ordens de serviço</a>
                <button *ngIf="rows.length && filtro !== 'todos'" pButton type="button" class="p-button-outlined"
                  label="Ver todas as trocas" (click)="filtro = 'todos'; atualizarResultados()"></button>
              </ng-template>
            </div>
          </ng-template>
          <footer class="fila-rodape">
            <div>
              <p aria-live="polite">Exibindo {{ intervaloVisivel }} de {{ resultados.length }} {{ resultados.length === 1 ? 'resultado' : 'resultados' }}</p>
              <small *ngIf="atualizadoEm">Atualizado às {{ atualizadoEm | date:'HH:mm' }}</small>
            </div>
            <div class="rodape-acoes">
              <button type="button" *ngIf="totalPaginas > 1" [disabled]="pagina === 0" (click)="pagina = pagina - 1">Anterior</button>
              <span *ngIf="totalPaginas > 1">Página {{ pagina + 1 }} de {{ totalPaginas }}</span>
              <button type="button" *ngIf="totalPaginas > 1" [disabled]="pagina + 1 >= totalPaginas" (click)="pagina = pagina + 1">Próxima</button>
              <button type="button" (click)="carregar()"><i class="pi pi-refresh" aria-hidden="true"></i> Atualizar</button>
            </div>
          </footer>
        </section>
      </ng-container>
    </div>
  `
})
export class OsPendentesTrocasPagamentoComponent implements OnInit {
  private readonly api = inject(OSService);
  private readonly router = inject(Router);
  private readonly mensagens = inject(MessageService);
  private readonly i18n = inject(TranslationService);

  readonly filtros: { id: FiltroPagamento; nome: string }[] = [
    { id: 'pendente', nome: 'Pendentes' },
    { id: 'confirmado', nome: 'Confirmadas' },
    { id: 'todos', nome: 'Todas' }
  ];
  rows: OSPendenteTrocaPagamento[] = [];
  resultados: OSPendenteTrocaPagamento[] = [];
  resumo = resumirPendencias([]);
  filtro: FiltroPagamento = 'pendente';
  ordem: OrdemPagamento = 'mais-antigas';
  busca = '';
  carregando = true;
  erro = false;
  atualizadoEm: Date | null = null;
  pagina = 0;
  private readonly tamanhoPagina = 12;
  readonly faixa = faixaPendencia;

  ngOnInit() { this.carregar(); }

  identificar(_indice: number, os: OSPendenteTrocaPagamento) { return os.id; }
  dinheiro(valor: number) { return moeda.format(valor); }

  get totalPaginas() { return Math.ceil(this.resultados.length / this.tamanhoPagina); }
  get paginaVisivel() {
    const inicio = this.pagina * this.tamanhoPagina;
    return this.resultados.slice(inicio, inicio + this.tamanhoPagina);
  }
  get intervaloVisivel() {
    if (this.totalPaginas < 2) return String(this.resultados.length);
    const inicio = this.pagina * this.tamanhoPagina;
    return (inicio + 1) + '–' + Math.min(inicio + this.tamanhoPagina, this.resultados.length);
  }

  idade(dias: number | null | undefined) {
    if (dias == null) return 'Data da pendência indisponível';
    if (dias === 0) return 'Hoje';
    return dias === 1 ? 'Há 1 dia' : 'Há ' + dias + ' dias';
  }

  atualizarResultados() {
    this.pagina = 0;
    this.resultados = filtrarPagamentos(this.rows, this.filtro, this.busca, this.ordem);
  }

  carregar() {
    this.carregando = true;
    this.erro = false;
    this.api.listPendentesPagamentoTrocas(true).subscribe({
      next: dados => {
        this.rows = dados ?? [];
        this.resumo = resumirPendencias(this.rows);
        this.atualizarResultados();
        this.atualizadoEm = new Date();
        this.carregando = false;
      },
      error: err => {
        this.carregando = false;
        this.erro = true;
        if (err.status === 403) {
          this.i18n.addToast(this.mensagens, 'warn', 'auth.interceptor.toast.forbiddenSummary', 'os.pendentesTrocas.toast.accessDenied');
          this.router.navigate(['/os']);
        }
      }
    });
  }
}
