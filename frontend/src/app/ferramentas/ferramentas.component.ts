import { ChangeDetectorRef, Component, ElementRef, ViewChild, OnInit, OnDestroy, inject, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { combineLatest, firstValueFrom, forkJoin, Subscription, tap, timeout, timer } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { Calibracao, Contexto, Evento, Ferramenta, FerramentaSecao, FerramentasService, ItemFerramenta, Pendente, ResumoVinculoPn, janelaCalibracao, requerAtencaoCalibracao } from './ferramentas.service';
import { criterioProvisorio } from './criterio-aceitacao';
import { TerminalFerramentaria, PareamentoFerramentaria } from './ferramentas.service';
import { FullscreenToggleComponent } from '../shared/fullscreen-toggle/fullscreen-toggle.component';
import { VinculosFerramentasPnComponent } from './vinculos-ferramentas-pn.component';

import { FerramentariaGridComponent, LinhaOperacional } from './ferramentaria-grid.component';

@Component({
  selector: 'app-ferramentas', standalone: true, imports: [CommonModule, FormsModule, RouterModule, FullscreenToggleComponent, VinculosFerramentasPnComponent, FerramentariaGridComponent],
  templateUrl: './ferramentas.component.html', styleUrls: ['../os/fluxo/fluxo-shared.css', './ferramentas.component.scss', './ferramentas-theme.scss', './ferramentaria-command.scss']
})
export class FerramentasComponent implements OnInit, OnDestroy {
  readonly api = inject(FerramentasService);
  private auth = inject(AuthService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private cdr = inject(ChangeDetectorRef);
  private cargaSeq = 0;
  @ViewChild('scanner') scanner?: ElementRef<HTMLInputElement>;
  @ViewChild('dialog') dialog?: ElementRef<HTMLElement>;
  @ViewChild('drawer') drawer?: ElementRef<HTMLElement>;
  @ViewChild('resultadoCards') resultadoCards?: ElementRef<HTMLElement>;
  @ViewChild('acervoBusca') acervoBusca?: ElementRef<HTMLInputElement>;
  @ViewChild('certificadoInput') certificadoInput?: ElementRef<HTMLInputElement>;
  arquivoErro = ''; lendoArquivo = false; arquivoTamanho = 0;
  private arquivoSequencia = 0;
  private focusAnterior?: HTMLElement;
  private subs = new Subscription();
  private osSolicitada: number | null=null;
  private osDaUrl: number | null = null;

  osOperacoes: number | null = null;
  linhasOperacionais: LinhaOperacional[] = [];
  private pnsPorItem = new Map<number, string[]>();
  cargaFalhou = false;
  readonly limparIndicador = () => this.router.navigate([], {
    relativeTo: this.route,
    queryParams: { filtro: null, osId: null },
    queryParamsHandling: 'merge'
  });
  buscaOperacoes='';
  visao = 'estacao'; modo = 'RETIRADA'; codigo = ''; busca = ''; filtro = 'TODOS'; filtroSecaoId: number | null = null;
  acervoVista: 'lista' | 'cards' | 'compacta' | 'kanban' = 'cards';
  acervoMenuId: number | null = null;
  readonly situacoesPrincipais: { id: string; label: string; icon: string; tom: string }[] = [
    { id: 'TODOS', label: 'Todas', icon: 'pi-th-large', tom: 'slate' },
    { id: 'DISPONIVEL', label: 'Disponíveis', icon: 'pi-check-circle', tom: 'teal' },
    { id: 'SOB_CUSTODIA', label: 'Em uso', icon: 'pi-user', tom: 'sky' },
    { id: 'CALIBRACAO_ATENCAO', label: 'Calibração', icon: 'pi-verified', tom: 'violet' },
    { id: 'ATRASADAS', label: 'Atrasos', icon: 'pi-clock', tom: 'amber' },
    { id: 'BLOQUEADA', label: 'Bloqueadas', icon: 'pi-lock', tom: 'rose' },
    { id: 'EM_LABORATORIO', label: 'Laboratório', icon: 'pi-building', tom: 'slate' },
  ];
  readonly situacoesAcervo = this.situacoesPrincipais;
  readonly kanbanColunas = [
    { id: 'DISPONIVEL', label: 'Disponíveis', tom: 'teal', icon: 'pi-check-circle' },
    { id: 'EM_USO', label: 'Em uso', tom: 'sky', icon: 'pi-user' },
    { id: 'CALIBRACAO_ATENCAO', label: 'Calibração', tom: 'violet', icon: 'pi-verified' },
    { id: 'BLOQUEADA', label: 'Bloqueadas', tom: 'rose', icon: 'pi-lock' },
  ];
  leituraMensagem = ''; leituraFalhou = false;
  itens: ItemFerramenta[] = []; cesta: ItemFerramenta[] = []; pendentes: Pendente[] = []; ciclos: Calibracao[] = [];
  contexto: Contexto = {pessoas: [], ordens: [], laboratorios: [], permissoes: [], secoes: []};
  secaoForm = { nome: '' };
  secaoCriando = false;
  secaoErro = '';
  secaoInline = false;
  secaoExpandida = new Set<number | string>();
  carregando = false; ocupado = false; erro = ''; aviso = ''; avisoErro = false; sincronizado?: Date;
  som = true;
  osId: number | null = null; mecanicoId: number | null = null; localizacao = ''; retorno = '';
  erroPreparacao = '';
  terminal?: TerminalFerramentaria;
  pareamento?: PareamentoFerramentaria;
  terminalErro=''; verificandoTerminal=false;
  get terminalPronto(){return !!this.terminal?.ferramentaria;}
  get exigeTerminalModal(){return ['devolver','enviar','receber','prepararPn'].includes(this.modal) || (this.modal==='confirmar' && !['CANCELAR','RECUSAR'].includes(this.form.etapa));}
  async atualizarTerminal(){
    if(!this.auth.isAuthenticated() || this.verificandoTerminal)return;
    this.verificandoTerminal=true;
    try {
      this.terminal=await firstValueFrom(this.api.get<TerminalFerramentaria>('/terminal'));this.terminalErro='';
      if(this.terminal.vinculada)this.pareamento=undefined;
      else if((this.visao !== 'operacoes' || this.pareamentoAberto) && (!this.pareamento?.codigo || !this.pareamento.expiraEm || new Date(this.pareamento.expiraEm).getTime()<Date.now()+60000))
        this.pareamento=await firstValueFrom(this.api.post<PareamentoFerramentaria>('/terminal/pareamento',{}));
    }catch{this.terminal=undefined;this.terminalErro= 'Não foi possível verificar esta máquina. Tente novamente.';}
    finally{this.verificandoTerminal=false;}
  }
  @ViewChild('terminalDialog') terminalDialog?: ElementRef<HTMLDialogElement>;
  pareamentoAberto = false;

  abrirPareamento() {
    this.terminalDialog?.nativeElement.showModal();
    this.pareamentoAberto = true;
    void this.atualizarTerminal();
  }

  scannerFocado = false; sugestaoMecanico = '';
  selecionarOs(id: number | null) {
    this.osId=id;this.sugestaoMecanico='';
    const ordem=this.contexto.ordens.find(o=>o.id===id);
    if(!this.tem('ESTACAO') && this.modo!=='TRANSFERENCIA'){this.mecanicoId=this.usuario?.id || null;if(ordem)this.sugestaoMecanico='A movimentação continuará sob sua responsabilidade.';return;}
    this.mecanicoId=null;
    if(!ordem)return;
    const pessoa=this.contexto.pessoas.find(p=>p.id===ordem.mecanicoResponsavelId);
    if(pessoa){this.mecanicoId=pessoa.id;this.sugestaoMecanico=`${pessoa.nome} sugerido pelo vínculo com a OS. Você pode alterar para esta movimentação.`;}
    else this.sugestaoMecanico=ordem.mecanicoResponsavelId?'O responsável da OS não está habilitado para receber ferramentas. Selecione outro mecânico.':'Esta OS não tem mecânico vinculado. Selecione o responsável pela movimentação.';
  }
  modal = ''; form: any = {}; selecionado?: ItemFerramenta; pendente?: Pendente; ciclo?: Calibracao;
  detalhes?: ItemFerramenta; eventos: Evento[] = []; impactos: any[] = []; de = ''; ate = ''; detalheCarregando = false;
  readonly criterioProvisorio = criterioProvisorio;
  certificadosBaixando = new Set<number>();
  certificadoDownloadIniciado?: number;
  identificarIndicador(_: number, indicador: { filtro: string }) { return indicador.filtro; }

  ngOnInit() {
    this.atualizarIndicadores();
    this.subs.add(combineLatest([this.route.paramMap,this.route.queryParamMap]).subscribe(([p,q]) => {
      const anterior = this.visao;
      this.visao = p.get('visao') || 'estacao';
      this.busca = '';
      const os = Number(q.get('osId'));
      const osDaUrl = Number.isSafeInteger(os) && os > 0 ? os : null;
      if (this.osDaUrl !== osDaUrl || anterior !== this.visao) {
        this.osDaUrl = osDaUrl;
        this.osOperacoes = osDaUrl;
        this.osSolicitada = osDaUrl;
        if (osDaUrl && this.contexto.ordens.some(ordem => ordem.id === osDaUrl)) {
          this.selecionarOs(osDaUrl);
          this.osSolicitada = null;
        }
      }
      const codigo = q.get('codigo');
      if (this.visao === 'estacao' && codigo) {
        this.mudarModo('RETIRADA');
        this.codigo = codigo;
      }
      const filtro=q.get('filtro') || 'TODOS';
      this.filtro=['TODOS','DISPONIVEL','SOB_CUSTODIA','EM_USO','ATRASADAS','BLOQUEADA','EM_LABORATORIO','CALIBRACAO_ATENCAO','CALIBRACAO','PENDENCIAS'].includes(filtro)?filtro:'TODOS';
      this.atualizarLinhasOperacionais();
      if(this.visao!=='operacoes' && this.filtro!=='TODOS')setTimeout(()=>this.focarResultados());
    }));
    if(this.auth.isAuthenticated()) this.carregar();
    this.subs.add(timer(30000,30000).subscribe(()=>{if(this.auth.isAuthenticated() && !this.ocupado && !this.carregando)this.carregar(false);}));
    this.subs.add(timer(3000,3000).subscribe(()=>{if(this.auth.isAuthenticated() && !this.terminalPronto && !this.ocupado)this.atualizarTerminal();}));
  }
  ngOnDestroy() {this.subs.unsubscribe();clearTimeout(this.leituraTimer);}
  tem(...codes: string[]) {return codes.some(c => this.contexto.permissoes.includes(`FERRAMENTAS_${c}`));}
  get usuario() {return this.auth.getCurrentUser();}
  naSecao(i: ItemFerramenta) {
    return !this.filtroSecaoId || Number(i.ferramenta.secaoId) === Number(this.filtroSecaoId);
  }
  get itensEscopo() { return this.itens.filter(i => this.naSecao(i)); }
  get disponiveis() {return this.itensEscopo.filter(i=>this.correspondeFiltro(i,'DISPONIVEL')).length;}
  get emUso() {return this.itensEscopo.filter(i=>this.correspondeFiltro(i,'SOB_CUSTODIA')).length;}
  get atrasadas() {return this.itensEscopo.filter(i=>this.correspondeFiltro(i,'ATRASADAS')).length;}
  get atencaoCal() {return this.itensEscopo.filter(i=>this.correspondeFiltro(i,'CALIBRACAO_ATENCAO')).length;}
  get totalEscopo() { return this.itensEscopo.length; }
  correspondeFiltro(i: ItemFerramenta,filtro: string) {
    try {
      if(filtro==='TODOS')return true;
      if(filtro==='SOB_CUSTODIA')return !!i.custodia;
      if(filtro==='ATRASADAS')return !!(i.atrasada || i.recolher);
      if(filtro==='CALIBRACAO_ATENCAO')return requerAtencaoCalibracao(i);
      return i.situacao===filtro;
    } catch {
      return false;
    }
  }
  contarSecao(secaoId: number | null) {
    if (secaoId == null) return this.itens.length;
    return this.itens.filter(i => Number(i.ferramenta.secaoId) === Number(secaoId)).length;
  }
  contarSituacao(situacaoId: string) {
    if (situacaoId === 'TODOS') return this.itensEscopo.length;
    return this.itensEscopo.filter(i => this.correspondeFiltro(i, situacaoId)).length;
  }
  kanbanBucket(i: ItemFerramenta): string {
    if (i.situacao === 'BLOQUEADA') return 'BLOQUEADA';
    if (i.situacao === 'EM_LABORATORIO' || this.correspondeFiltro(i, 'CALIBRACAO_ATENCAO')) return 'CALIBRACAO_ATENCAO';
    if (i.situacao === 'EM_USO' || !!i.custodia) return 'EM_USO';
    return 'DISPONIVEL';
  }
  itensKanban(situacaoId: string) {
    return this.filtrados.filter(i => this.kanbanBucket(i) === situacaoId);
  }
  setAcervoVista(vista: 'lista' | 'cards' | 'compacta' | 'kanban', event?: Event) {
    event?.stopPropagation();
    this.acervoVista = vista;
    this.acervoMenuId = null;
  }
  stopBubble(event?: Event) { event?.stopPropagation(); }
  toggleAcervoMenu(id: number, event?: Event) {
    event?.stopPropagation();
    this.acervoMenuId = this.acervoMenuId === id ? null : id;
  }
  acaoAcervo(acao: 'ver' | 'editar' | 'estacao', i: ItemFerramenta, event?: Event) {
    event?.stopPropagation();
    this.acervoMenuId = null;
    if (acao === 'ver') { this.ver(i); return; }
    if (acao === 'editar') { this.abrir('editar', i); return; }
    this.codigo = i.ferramenta.codigo;
    void this.navegar('estacao');
  }
  get bloqueadas() { return this.itensEscopo.filter(i => this.correspondeFiltro(i, 'BLOQUEADA')).length; }
  iconeSecao(nome?: string | null, idx = 0) {
    const n = (nome || '').toLocaleLowerCase('pt-BR');
    if (n.includes('motor')) return 'pi-cog';
    if (n.includes('bomb')) return 'pi-sync';
    if (n.includes('eletr') || n.includes('eletrô') || n.includes('eletro')) return 'pi-bolt';
    if (n.includes('calib') || n.includes('metrolog')) return 'pi-verified';
    if (n.includes('torque') || n.includes('geral')) return 'pi-wrench';
    return ['pi-folder', 'pi-box', 'pi-sitemap', 'pi-th-large', 'pi-briefcase'][idx % 5];
  }
  tomSecao(idx = 0) {
    return ['sky', 'teal', 'amber', 'violet', 'rose'][idx % 5];
  }
  selecionarSecao(id: number | null) {
    this.filtroSecaoId = id;
    this.atualizarMovimentacoes();
  }
  get tituloFiltro() {return ({DISPONIVEL:'Disponíveis agora',SOB_CUSTODIA:'Sob custódia',EM_USO:'Em uso',ATRASADAS:'Retorno e recolhimento',BLOQUEADA:'Ferramentas bloqueadas',EM_LABORATORIO:'Em laboratório',CALIBRACAO_ATENCAO:'Atenção à calibração'} as Record<string,string>)[this.filtro] || 'Todas as ferramentas';}
  get descricaoFiltro() {return ({DISPONIVEL:'Exemplares regulares e livres para retirada.',SOB_CUSTODIA:'Todas as custódias ativas, incluindo ferramentas bloqueadas que precisam ser recolhidas.',ATRASADAS:'Exemplares com retorno em atraso ou restrição que exige recolhimento.',CALIBRACAO_ATENCAO:'Instrumentos dentro da janela de alerta, vencidos ou sem calibração aprovada.'} as Record<string,string>)[this.filtro] || 'Exemplares que correspondem à situação selecionada.';}
  janela(i: ItemFerramenta) {return janelaCalibracao(i);}
  get filtrados() {
    const q=this.busca.trim().toLocaleLowerCase('pt-BR');
    return this.itens.filter(i => this.naSecao(i) && (!q || [i.ferramenta.codigo,i.ferramenta.descricao,i.ferramenta.serie,i.ferramenta.secaoNome,i.mecanico,i.osNumero].some(v=>v?.toLocaleLowerCase('pt-BR').includes(q))) &&
      this.correspondeFiltro(i,this.filtro));
  }
  get secoes(): FerramentaSecao[] {
    return this.contexto.secoes || [];
  }
  get secoesDashboard() {
    const mapa = new Map<string, { id: number | null; nome: string; itens: ItemFerramenta[]; disponiveis: number; emUso: number; bloqueadas: number }>();
    for (const s of this.secoes) {
      mapa.set(String(s.id), { id: s.id, nome: s.nome, itens: [], disponiveis: 0, emUso: 0, bloqueadas: 0 });
    }
    for (const i of this.filtrados) {
      const key = i.ferramenta.secaoId != null ? String(i.ferramenta.secaoId) : 'sem';
      if (!mapa.has(key)) {
        mapa.set(key, {
          id: i.ferramenta.secaoId ?? null,
          nome: i.ferramenta.secaoNome || 'Sem seção',
          itens: [], disponiveis: 0, emUso: 0, bloqueadas: 0
        });
      }
      const g = mapa.get(key)!;
      g.itens.push(i);
      if (i.situacao === 'DISPONIVEL') g.disponiveis++;
      else if (i.situacao === 'EM_USO') g.emUso++;
      else g.bloqueadas++;
    }
    return Array.from(mapa.values())
      .filter(g => g.itens.length > 0 || g.id != null)
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }
  toggleSecao(id: number | string | null) {
    const key = id == null ? 'sem' : id;
    if (this.secaoExpandida.has(key)) this.secaoExpandida.delete(key);
    else this.secaoExpandida.add(key);
  }
  secaoAberta(id: number | string | null) {
    return this.secaoExpandida.has(id == null ? 'sem' : id);
  }
  get instrumentos() {return this.filtrados.filter(i=>i.ferramenta.exigeCalibracao);}
  get operacoesItens(){const q=this.buscaOperacoes.trim().toLocaleLowerCase('pt-BR');return this.itens.filter(i=>this.naSecao(i) && (!this.osOperacoes || i.custodia?.osId===this.osOperacoes) && (!q || [i.ferramenta.codigo,i.ferramenta.descricao,i.mecanico,i.osNumero].join(' ').toLocaleLowerCase('pt-BR').includes(q)));}
  get operacoesPendentes(){
    const q=this.buscaOperacoes.trim().toLocaleLowerCase('pt-BR');
    const idsSecao=new Set(this.itensEscopo.map(i=>i.ferramenta.id));
    return this.pendentes.filter(p=>
      (!this.filtroSecaoId || idsSecao.has(p.movimento.ferramentaId)) &&
      (!this.osOperacoes || p.movimento.osId===this.osOperacoes) &&
      (!q || [p.codigo,p.descricao,p.mecanico,p.osNumero].join(' ').toLocaleLowerCase('pt-BR').includes(q)));
  }
  get nomeSecaoAtiva() {
    if (this.filtroSecaoId == null) return null;
    return this.secoes.find(s => s.id === this.filtroSecaoId)?.nome || null;
  }
  get operacoesRetornos(){return this.operacoesItens.filter(i=>i.custodia).sort((a,b)=>Number(b.recolher || b.atrasada)-Number(a.recolher || a.atrasada) || (a.custodia!.retornoPrevisto || '').localeCompare(b.custodia!.retornoPrevisto || ''));}
  get operacoesCiclos(){const ids=new Set(this.operacoesItens.map(i=>i.ferramenta.id));return this.ciclosAbertos.filter(c=>ids.has(c.ferramentaId));}
  modoCentral: 'integrada' | 'operacional' | 'apoio' = 'integrada';

  indicadoresOperacionais: { filtro: string; nome: string; icone: string; valor: number; alerta?: boolean; tendencia?: string }[] = [];
  private historicoIndicadores = new Map<string, number[]>();

  private atualizarIndicadores() {
    const ciclos = new Set(this.ciclosAbertos.map(ciclo => ciclo.ferramentaId));
    const calibracao = this.itens.filter(item => ciclos.has(item.ferramenta.id) || requerAtencaoCalibracao(item)).length;
    const indicadores = [
      { filtro: 'DISPONIVEL', nome: 'Disponíveis', icone: 'pi-check-circle', valor: this.disponiveis },
      { filtro: 'SOB_CUSTODIA', nome: 'Sob custódia', icone: 'pi-wrench', valor: this.emUso },
      { filtro: 'ATRASADAS', nome: 'Retorno e recolhimento', icone: 'pi-clock', valor: this.atrasadas, alerta: this.atrasadas > 0 },
      { filtro: 'CALIBRACAO', nome: 'Calibração', icone: 'pi-verified', valor: calibracao, alerta: this.atencaoCal > 0 || this.ciclosAbertos.some(ciclo => this.cicloAtrasado(ciclo)) },
      { filtro: 'PENDENCIAS', nome: 'Pendências', icone: 'pi-inbox', valor: this.pendentes.length, alerta: this.pendentes.length > 0 }
    ];
    this.indicadoresOperacionais = indicadores.map(indicador => {
      const anteriores = this.historicoIndicadores.get(indicador.filtro) || [];
      const amostras = this.sincronizado ? [...anteriores, indicador.valor].slice(-8) : anteriores;
      this.historicoIndicadores.set(indicador.filtro, amostras);
      const menor = Math.min(...amostras);
      const variacao = Math.max(...amostras) - menor;
      const tendencia = amostras.length < 2 ? undefined : amostras.map((valor, indice) =>
        `${indice * 36 / (amostras.length - 1)},${variacao ? 12 - (valor - menor) * 10 / variacao : 7}`
      ).join(' ');
      return { ...indicador, tendencia };
    });
  }

  atualizarPns(resumo: ResumoVinculoPn[]) {
    const vinculos = new Map<number, string[]>();
    for (const { pn, ferramentas } of resumo) {
      for (const { id } of ferramentas) {
        const pns = vinculos.get(id) || [];
        pns.push(pn);
        vinculos.set(id, pns);
      }
    }
    this.pnsPorItem = vinculos;
    this.atualizarLinhasOperacionais();
  }

  private atualizarLinhasOperacionais() {
    if (this.visao !== 'operacoes') return;
    const filtro = this.filtro;
    const ciclos = new Map(this.ciclosAbertos.map(ciclo => [ciclo.ferramentaId, ciclo]));
    const linhas: LinhaOperacional[] = [];
    if (filtro === 'TODOS' || filtro === 'PENDENCIAS') {
      for (const pendente of this.pendentes) {
        const { movimento } = pendente;
        const pns = new Set(this.pnsPorItem.get(movimento.ferramentaId));
        if (movimento.pnSolicitacao) pns.add(movimento.pnSolicitacao);
        linhas.push({
          id: 'movimento-' + movimento.id, codigo: pendente.codigo, descricao: pendente.descricao,
          osId: movimento.osId, osNumero: pendente.osNumero, responsavel: pendente.mecanico,
          prazo: movimento.retornoPrevisto, pns: [...pns], pendente,
          status: movimento.tipo === 'INTERESSE'
            ? (movimento.pnSolicitacao ? 'Solicitação por PN' : 'Interesse registrado')
            : this.rotulo(movimento.tipo) + ' · ' + (movimento.entregaPor ? 'Conferência pendente' : 'Entrega pendente')
        });
      }
    }

    for (const item of this.itens) {
      const { ferramenta, custodia } = item;
      const ciclo = ciclos.get(ferramenta.id);
      const atencao = requerAtencaoCalibracao(item);
      const base = {
        item, codigo: ferramenta.codigo, descricao: ferramenta.descricao,
        osId: custodia?.osId, osNumero: item.osNumero, responsavel: item.mecanico,
        pns: this.pnsPorItem.get(ferramenta.id)
      };
      if (['TODOS', 'CALIBRACAO', 'CALIBRACAO_ATENCAO'].includes(filtro) && (atencao || (ciclo && filtro !== 'CALIBRACAO_ATENCAO'))) {
        const atraso = ciclo && this.cicloAtrasado(ciclo);
        linhas.push({
          ...base, id: 'calibracao-' + ferramenta.id, ciclo,
          prazo: ciclo?.retornoPrevisto || ferramenta.proximaCalibracao,
          alerta: !!atraso || (!ciclo && atencao),
          status: atraso ? 'Retorno do laboratório em atraso' : ciclo ? this.rotulo(ciclo.status)
            : ferramenta.proximaCalibracao ? 'Programar calibração' : 'Sem calibração aprovada'
        });
      }
      if ((filtro === 'TODOS' && custodia) ||
          (!['TODOS', 'PENDENCIAS', 'CALIBRACAO', 'CALIBRACAO_ATENCAO'].includes(filtro) && this.correspondeFiltro(item, filtro))) {
        linhas.push({
          ...base, id: 'exemplar-' + ferramenta.id, prazo: custodia?.retornoPrevisto,
          alerta: item.recolher || item.atrasada,
          status: item.recolher ? 'Recolhimento necessário' : item.atrasada ? 'Retorno em atraso'
            : custodia ? 'Sob custódia' : this.rotulo(item.situacao)
        });
      }
    }
    this.linhasOperacionais = linhas.sort((a, b) => Number(!!b.alerta) - Number(!!a.alerta)
      || (a.prazo || '').localeCompare(b.prazo || ''));
  }

  async operarOs(osId = this.osOperacoes, codigo?: string) {
    if (!osId) return;
    await this.router.navigate(['/ferramentas'], { queryParams: { osId, codigo } });
  }

  ultimasMovimentacoes: { em: string; titulo: string; detalhe: string; tom: string; item?: ItemFerramenta }[] = [];
  private atualizarMovimentacoes() {
    try {
      const rows: { em: string; titulo: string; detalhe: string; tom: string; item?: ItemFerramenta }[] = [];
      const idsSecao = new Set(this.itensEscopo.map(i => i.ferramenta.id));
      for (const p of this.pendentes) {
        if (!p?.movimento) continue;
        if (this.filtroSecaoId && !idsSecao.has(p.movimento.ferramentaId)) continue;
        rows.push({
          em: p.movimento.criadoEm,
          titulo: `${p.codigo || '—'} · ${this.rotulo(p.movimento.tipo)}`,
          detalhe: `OS ${p.osNumero || '—'} · ${p.mecanico || '—'}`,
          tom: 'sky',
          item: this.itens.find(i => i.ferramenta.id === p.movimento.ferramentaId)
        });
      }
      for (const i of this.itensEscopo) {
        if (!i.custodia?.retiradaEm) continue;
        rows.push({
          em: i.custodia.retiradaEm,
          titulo: `${i.ferramenta.codigo} sob custódia`,
          detalhe: `${i.mecanico || 'Ferramentaria'}${i.osNumero ? ' · OS ' + i.osNumero : ''}`,
          tom: i.atrasada || i.recolher ? 'amber' : 'teal',
          item: i
        });
      }
      for (const c of this.ciclosAbertos) {
        const item = this.itens.find(i => i.ferramenta.id === c.ferramentaId);
        if (this.filtroSecaoId && item && !this.naSecao(item)) continue;
        rows.push({
          em: c.enviadaEm,
          titulo: `${item?.ferramenta.codigo || 'Instrumento'} · ${this.rotulo(c.status)}`,
          detalhe: 'Calibração',
          tom: 'violet',
          item
        });
      }
      this.ultimasMovimentacoes = rows
        .filter(r => !!r.em)
        .sort((a, b) => String(b.em).localeCompare(String(a.em)))
        .slice(0, 8);
    } catch {
      this.ultimasMovimentacoes = [];
    }
  }
  get ciclosAbertos() {return this.ciclos.filter(c=>['EM_LABORATORIO','EM_ANALISE'].includes(c.status));}
  get titulo() {return ({operacoes:'Central de operações',estacao:'Estação de ferramentas',acervo:'Acervo de ferramentas',secoes:'Seções do acervo',calibracao:'Gestão de calibração',pendencias:'Movimentações pendentes',minhas:'Minhas ferramentas'} as any)[this.visao] || 'Estação de ferramentas';}
  get iconeVisao() {return ({operacoes:'pi-compass',estacao:'pi-barcode',acervo:'pi-box',secoes:'pi-th-large',calibracao:'pi-verified',pendencias:'pi-inbox',minhas:'pi-wrench'} as any)[this.visao] || 'pi-barcode';}
  get subtitulo() {return ({operacoes:'Ferramentaria e calibração conectadas à execução das ordens de serviço.',estacao:'Da leitura à liberação. Cada ferramenta, cada responsável, cada movimento.',acervo:'Identificação individual e rastreabilidade ao longo de toda a operação.',secoes:'Organize o acervo por seções físicas ou funcionais e localize qualquer exemplar em segundos.',calibracao:'Planeje, acompanhe e libere instrumentos com evidências e decisão técnica.',pendencias:'Confira a entrega e o destinatário para concluir o registro pela ferramentaria.',minhas:'Acompanhe os itens sob sua responsabilidade.'} as any)[this.visao];}
  async carregar(visivel=true, forcar=false) {
    if(this.carregando && !forcar)return;
    const seq = ++this.cargaSeq;
    this.carregando=true;
    this.cdr.markForCheck();
    try {
      const [itens,contexto,pendentes,ciclos] = await firstValueFrom(forkJoin([
        this.api.get<ItemFerramenta[]>().pipe(tap(itens => {
          if (seq !== this.cargaSeq) return;
          this.itens = Array.isArray(itens) ? itens : [];
          this.cdr.markForCheck();
        })),
        this.api.get<Contexto>('/contexto'),
        this.api.get<Pendente[]>('/movimentos'),
        this.api.get<Calibracao[]>('/calibracoes')
      ]).pipe(timeout(20000)));
      if (seq !== this.cargaSeq) return;
      this.itens = Array.isArray(itens) ? itens : [];
      this.contexto = contexto || {pessoas: [], ordens: [], laboratorios: [], permissoes: [], secoes: []};
      this.pendentes = Array.isArray(pendentes) ? pendentes : [];
      this.ciclos = Array.isArray(ciclos) ? ciclos : [];
      this.sincronizado = new Date();
      this.cargaFalhou = false;
      this.atualizarMovimentacoes();
      this.atualizarLinhasOperacionais();
      if(this.osSolicitada && this.contexto.ordens.some(o=>o.id===this.osSolicitada)){this.selecionarOs(this.osSolicitada);this.osSolicitada=null;}
      this.cesta=this.cesta.map(i=>this.itens.find(n=>n.ferramenta.id===i.ferramenta.id) || i);
      if(this.modo!=='TRANSFERENCIA' && !this.tem('ESTACAO') && this.tem('MECANICO') && this.usuario)this.mecanicoId=this.usuario.id;
      if(!this.retorno){const d=new Date();d.setHours(d.getHours()+2);this.retorno=this.localDateTime(d);}
      this.erro='';
      this.carregando=false;
      this.cdr.detectChanges();
      if(visivel)setTimeout(()=>this.filtro!=='TODOS'?this.focarResultados():this.focar(),0);
      void this.atualizarTerminal();
    }catch(e){
      if (seq === this.cargaSeq) {
        this.cargaFalhou = true;
        this.falha(e);
      }
    }finally{
      if (seq === this.cargaSeq) {
        this.carregando=false;
        this.cdr.markForCheck();
      }
    }
  }
  async navegar(v: string){await this.router.navigate(v==='estacao'?['/ferramentas']:['/ferramentas',v]);}
  async verFiltro(filtro: string){
    if (this.visao === 'operacoes') {
      if (this.modoCentral === 'apoio') this.modoCentral = 'integrada';
      const proximoFiltro = this.filtro === filtro ? 'TODOS' : filtro;
      await this.alterarFiltro(proximoFiltro);
      return;
    }
    this.busca='';
    await this.router.navigate(['/ferramentas',filtro==='CALIBRACAO_ATENCAO'?'calibracao':'acervo'],{queryParams:{filtro}});
    setTimeout(()=>this.focarResultados());
  }
  async alterarFiltro(filtro: string){await this.router.navigate([],{relativeTo:this.route,queryParams:{filtro:filtro==='TODOS'?null:filtro},queryParamsHandling:'merge'});}
  private focarResultados(){
    const el=this.resultadoCards?.nativeElement;if(!el)return;
    el.focus({preventScroll:true});
    el.scrollIntoView({block:'start',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
  }
  localDateTime(d: Date) {const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(d);const part=(k:string)=>parts.find(p=>p.type===k)!.value;return `${part('year')}-${part('month')}-${part('day')}T${part('hour')}:${part('minute')}`;}
  hoje() {const p=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());return ['year','month','day'].map(k=>p.find(x=>x.type===k)!.value).join('-');}
  rotulo(s?: string) {return ({DISPONIVEL:'Disponível',EM_USO:'Em uso',BLOQUEADA:'Bloqueada',EM_LABORATORIO:'No laboratório',EM_ANALISE:'Em análise',APROVADA:'Aprovada',REPROVADA:'Reprovada',RETIRADA:'Retirada',TRANSFERENCIA:'Transferência',INTERESSE:'Interesse',REGULAR:'Íntegra e conferida',AVARIA:'Avaria',INSPECAO:'Inspeção necessária',PERDA:'Perda',DESVIO:'Suspeita de desvio',CHECAGEM:'Checagem intermediária',BAIXA:'Baixa'} as any)[s || ''] || (s || '').replaceAll('_',' ').toLowerCase();}
  etapaEstacao = 1;
  consultaRapida = false;
  duplicadosEstacao = 0;
  leiturasEstacao = 0;
  tempoLeituras = 0;
  private ultimaLeitura?: number;
  private leituraTimer?: ReturnType<typeof setTimeout>;
  readonly etapasEstacao = ['Dados da movimentação', 'Bipagem', 'Conferência', 'Finalização'];

  get requerDadosEstacao() {return !['DEVOLUCAO','CONSULTA'].includes(this.modo);}
  get dadosEstacaoValidos() {return !!(this.osId && this.mecanicoId && this.localizacao.trim() && this.retorno);}
  get ordemEstacao() {return this.contexto.ordens.find(o=>o.id===this.osId);}
  get mecanicoEstacao() {return this.contexto.pessoas.find(p=>p.id===this.mecanicoId)?.nome || (!this.tem('ESTACAO') && this.mecanicoId===this.usuario?.id ? this.usuario?.nome : undefined);}
  get pendenciasEstacao() {return this.cesta.filter(i=>i.restricao || requerAtencaoCalibracao(i)).length;}
  get tituloEstacao() {
    return ({RETIRADA:'Retirada de ferramentas', DEVOLUCAO:'Devolução de ferramentas', TRANSFERENCIA:'Transferência de ferramentas', INTERESSE:'Interesse em ferramentas', CONSULTA:'Consulta de ferramentas'} as Record<string,string>)[this.modo];
  }
  get acaoEstacao() {
    if(this.etapaEstacao===1)return 'Ir para bipagem';
    if(this.etapaEstacao===2)return `Conferir itens (${this.cesta.length})`;
    if(this.etapaEstacao===3)return 'Ir para finalização';
    if(this.modo==='DEVOLUCAO')return 'Confirmar devoluções';
    if(this.modo==='INTERESSE')return 'Registrar interesse';
    const operacao=this.modo==='TRANSFERENCIA'?'transferência':'retirada';
    return `Enviar ${operacao} para confirmação (${this.cesta.length})`;
  }

  private reiniciarEstacao() {
    this.etapaEstacao=this.requerDadosEstacao?1:2;
    this.consultaRapida=false;
    this.duplicadosEstacao=0;
    this.leiturasEstacao=0;
    this.tempoLeituras=0;
    this.ultimaLeitura=undefined;
    this.erroPreparacao='';
  }

  irEtapaEstacao(etapa: number) {
    if(this.ocupado || (etapa===1 && !this.requerDadosEstacao))return;
    if(etapa>1 && this.requerDadosEstacao && !this.dadosEstacaoValidos)return;
    if(etapa>2 && (!this.cesta.length || this.modo==='CONSULTA'))return;
    this.etapaEstacao=etapa;this.consultaRapida=false;this.limparLeitura();
    this.erroPreparacao='';
    if(etapa===2)setTimeout(()=>this.focar());
    else setTimeout(()=>document.getElementById(etapa===1?'station-data-heading':'station-review-heading')?.focus());
  }

  avancarEstacao() {
    if(this.ocupado || this.consultaRapida || this.modo==='CONSULTA')return;
    if(this.etapaEstacao===4)void this.preparar();
    else this.irEtapaEstacao(this.etapaEstacao+1);
  }

  consultarEstacao() {
    if(this.ocupado)return;
    this.consultaRapida=this.modo!=='CONSULTA';
    this.limparLeitura();
    setTimeout(()=>this.focar());
  }

  calibracaoEstacao(item: ItemFerramenta) {
    if(!item.ferramenta.exigeCalibracao)return 'Não se aplica';
    if(item.diasCalibracao==null)return 'Sem validade registrada';
    if(item.diasCalibracao<0)return 'Vencida';
    return requerAtencaoCalibracao(item)?'Próxima do vencimento':'Válida';
  }
  mudarModo(m: string){if(this.ocupado || m===this.modo)return;this.modo=m;this.reiniciarEstacao();if(m==='TRANSFERENCIA')this.mecanicoId=null;else if(!this.tem('ESTACAO'))this.mecanicoId=this.usuario?.id || null;this.cesta=[];this.aviso='';this.codigo='';this.limparLeitura();setTimeout(()=>this.focar());}
  focar(){if(!this.modal && !this.detalhes && this.visao==='estacao' && this.auth.isAuthenticated())this.scanner?.nativeElement.focus();}
  bipar() {
    if(this.ocupado)return;
    const codigo=this.codigo.trim().toUpperCase();if(!codigo)return;
    if(!this.sincronizado){this.feedbackLeitura(this.carregando?'Aguarde o carregamento do acervo antes de confirmar o código.':'O acervo não foi carregado. Clique em Atualizar e tente novamente.',true);return;}
    const i=this.itens.find(i=>i.ferramenta.codigo.toUpperCase()===codigo);
    if(!i){this.feedbackLeitura(this.itens.length?'Código não encontrado. Confira a etiqueta ou cadastre o exemplar.':'Nenhuma ferramenta cadastrada. Cadastre o exemplar no Acervo antes de fazer a leitura.',true);return;}
    if(this.modo==='CONSULTA' || this.consultaRapida){this.consultaRapida=false;this.codigo='';this.limparLeitura();this.ver(i);return;}
    if(this.cesta.some(n=>n.ferramenta.id===i.ferramenta.id)){this.duplicadosEstacao++;this.feedbackLeitura(`${codigo} já está na conferência.`,true);return;}
    if(['RETIRADA','TRANSFERENCIA'].includes(this.modo) && (i.restricao || (this.modo==='RETIRADA' && i.custodia))){this.feedbackLeitura(i.restricao || `${codigo} já está em uso por ${i.mecanico}. Registre um interesse ou transferência.`,true);return;}
    if(['DEVOLUCAO','TRANSFERENCIA'].includes(this.modo) && !i.custodia){this.feedbackLeitura('Este exemplar não possui custódia ativa.',true);return;}
    const agora=performance.now();
    if(this.ultimaLeitura!==undefined)this.tempoLeituras+=agora-this.ultimaLeitura;
    this.ultimaLeitura=agora;
    this.leiturasEstacao++;
    this.cesta=[...this.cesta,i];this.codigo='';this.feedbackLeitura(`${i.ferramenta.descricao} · ${codigo} · ${this.rotulo(i.situacao)} · Calibração: ${this.calibracaoEstacao(i)} · Adicionada à conferência.`);this.focar();
  }
  limparLeitura(){clearTimeout(this.leituraTimer);this.leituraMensagem='';this.leituraFalhou=false;}
  private feedbackLeitura(mensagem: string,erro=false){clearTimeout(this.leituraTimer);this.leituraMensagem=mensagem;this.leituraFalhou=erro;this.aviso='';if(this.som)this.beep(erro);this.focar();if(erro)this.scanner?.nativeElement.select();else this.leituraTimer=setTimeout(()=>this.limparLeitura(),2000);}
  notificar(msg: string,erro=false){this.aviso=msg;this.avisoErro=erro;if(this.som)this.beep(erro);}
  private beep(erro: boolean){try {const ctx=new AudioContext();const o=ctx.createOscillator();const g=ctx.createGain();o.connect(g);g.connect(ctx.destination);o.frequency.value=erro?220:880;g.gain.value=.035;o.start();o.stop(ctx.currentTime+.10);o.onended=()=>ctx.close();}catch{}}
  remover(id: number){this.cesta=this.cesta.filter(i=>i.ferramenta.id!==id);if(!this.cesta.length && this.etapaEstacao>2)this.irEtapaEstacao(2);else this.focar();}
  async preparar(){
    this.erroPreparacao='';
    if(this.ocupado || !this.cesta.length)return;
    if(this.modo==='DEVOLUCAO'){this.abrir('devolver',this.cesta[0]);return;}
    if(this.tem('ESTACAO') && this.modo!=='INTERESSE' && !this.terminalPronto){this.erroPreparacao='Use uma máquina pareada à Ferramentaria para preparar esta operação. Consulte a identificação do terminal acima.';return;}
    const campos=[{valor:this.osId,nome:'a ordem de serviço',indice:0},{valor:this.mecanicoId,nome:'o mecânico responsável',indice:1},{valor:this.localizacao.trim(),nome:'a localização informada',indice:2},{valor:this.retorno,nome:'a previsão de retorno',indice:3}];
    const faltante=campos.find(c=>!c.valor);
    if(faltante){this.erroPreparacao=`Preencha ${faltante.nome} para continuar.`;const campo=document.querySelectorAll<HTMLElement>('.operation-fields select, .operation-fields input')[faltante.indice];campo?.focus();campo?.scrollIntoView({block:'center',behavior:'smooth'});return;}
    this.ocupado=true;
    try {await firstValueFrom(this.api.post('/movimentos',{ferramentas:this.cesta.map(i=>i.ferramenta.id),osId:this.osId,mecanicoId:this.mecanicoId,localizacao:this.localizacao,retornoPrevisto:this.retorno,tipo:this.modo}));this.cesta=[];this.reiniciarEstacao();await this.carregar(false);this.notificar('Preparação registrada. Confirme a entrega e o recebimento em Pendências.');await this.navegar('pendencias');}
    catch(e){this.falha(e);this.erroPreparacao=this.erro;}finally{this.ocupado=false;}
  }
  abrir(modal: string,i?: ItemFerramenta,c?: Calibracao,p?: Pendente,etapa?: string){
    this.arquivoSequencia++;this.arquivoErro='';this.lendoArquivo=false;this.arquivoTamanho=0;
    this.focusAnterior=document.activeElement as HTMLElement;this.modal=modal;this.selecionado=i;this.ciclo=c;this.pendente=p;this.erro='';
    this.form=modal==='cadastro'?{codigo:'',descricao:'',tipo:'',marca:'',modelo:'',serie:'',posicao:'',secaoId:this.secoes[0]?.id ?? null,exigeCalibracao:false,intervalo:6,unidade:'MESES',alertas:'30,15,7',criterio:''}:
      modal==='editar'?{...i!.ferramenta,justificativa:''}:
      modal==='secao'?{nome:''}:
      modal==='confirmar'?{etapa,justificativa:'',retornoPrevisto:p?.movimento.retornoPrevisto?.slice(0,16)}:
      modal==='prepararPn'?{localizacao:p?.movimento.localizacao,retornoPrevisto:p?.movimento.retornoPrevisto?.slice(0,16)}:
      modal==='enviar'?{laboratorioId:null,enviadaEm:this.hoje(),retornoPrevisto:'',condicaoEnvio:''}:
      modal==='receber'?{realizadaEm:this.hoje(),certificado:'',arquivoNome:'',arquivoBase64:'',resultados:'',conferenciaFisica:false}:
      modal==='analisar'?{aprovada:true,justificativa:''}:
      modal==='laboratorio'?{nome:'',contato:'',escopo:'',consultaAcreditacao:''}:
      {condicao:modal==='ocorrencia'?'INSPECAO':'REGULAR',justificativa:'',localizacao:i?.custodia?.localizacao || '',retornoPrevisto:i?.custodia?.retornoPrevisto?.slice(0,16) || ''};
    if(modal==='secao'){this.secaoForm={nome:''};this.secaoErro='';this.secaoInline=false;}
    if(modal==='cadastro'||modal==='editar'){this.secaoInline=false;this.secaoErro='';}
    setTimeout(()=>this.dialog?.nativeElement.querySelector<HTMLElement>('input,select,textarea,button')?.focus());
  }
  fechar(){if(this.ocupado||this.secaoCriando)return;this.arquivoSequencia++;this.lendoArquivo=false;this.modal='';this.erro='';this.secaoErro='';setTimeout(()=>{this.focusAnterior?.focus();this.focar();});}
  async criarSecaoRapida() {
    if (this.secaoCriando) return;
    const nome = (this.modal === 'secao' ? this.form.nome : this.secaoForm.nome)?.trim();
    if (!nome) { this.secaoErro = 'Informe o nome da seção.'; return; }
    this.secaoCriando = true; this.secaoErro = ''; this.erro = '';
    try {
      const criada = await firstValueFrom(this.api.post<FerramentaSecao>('/secoes', { nome }));
      const atuais = [...(this.contexto.secoes || [])];
      if (!atuais.some(s => s.id === criada.id)) {
        atuais.push(criada);
        atuais.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
      }
      this.contexto = { ...this.contexto, secoes: atuais };
      if (['cadastro', 'editar'].includes(this.modal)) {
        this.form.secaoId = criada.id;
        this.secaoInline = false;
        this.notificar(`Seção “${criada.nome}” disponível na combo.`);
      } else if (this.modal === 'secao') {
        this.modal = '';
        this.notificar(`Seção “${criada.nome}” criada.`);
        if (this.visao === 'secoes') this.secaoExpandida.add(criada.id);
      }
      this.secaoForm = { nome: '' };
    } catch (e) {
      this.falha(e);
      this.secaoErro = this.erro || 'Não foi possível criar a seção.';
    } finally {
      this.secaoCriando = false;
    }
  }
  @HostListener('document:keydown',['$event']) teclado(e: KeyboardEvent){
    if(e.key==='Escape' && !this.ocupado){if(this.modal)this.fechar();else if(this.detalhes){this.detalhes=undefined;setTimeout(()=>this.focar());}else if(this.visao==='estacao' && (this.etapaEstacao===2 || this.consultaRapida)){this.codigo='';this.consultaRapida=false;this.limparLeitura();setTimeout(()=>this.focar());}}
    if(e.key==='F2' && this.auth.isAuthenticated()){e.preventDefault();this.navegar('estacao').then(()=>{if(!this.modal && !this.detalhes){if(this.consultaRapida)this.focar();else if(this.requerDadosEstacao && !this.dadosEstacaoValidos)document.querySelector<HTMLElement>('.station-data select')?.focus();else this.irEtapaEstacao(2);}});}
    if(this.visao==='estacao' && this.auth.isAuthenticated() && !this.modal && !this.detalhes && !this.ocupado && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey){
      if(e.key==='F3'){e.preventDefault();this.consultarEstacao();}
      if(e.key==='F4'){e.preventDefault();this.avancarEstacao();}
    }
    if((e.ctrlKey || e.metaKey) && (e.key==='k' || e.key==='K') && this.visao==='acervo' && !this.modal){
      e.preventDefault();
      this.acervoBusca?.nativeElement.focus();
      this.acervoBusca?.nativeElement.select();
    }
    const surface=this.modal?this.dialog:this.detalhes?this.drawer:undefined;
    if(e.key==='Tab' && surface){const elements=Array.from(surface.nativeElement.querySelectorAll<HTMLElement>('button:not([disabled]),input:not([disabled]),select,textarea,[tabindex="0"]'));const first=elements[0],last=elements[elements.length-1];if(e.shiftKey && document.activeElement===first){e.preventDefault();last?.focus();}else if(!e.shiftKey && document.activeElement===last){e.preventDefault();first?.focus();}}
  }
  get modalTitulo(){return ({cadastro:'Novo exemplar',editar:'Editar cadastro',secao:'Nova seção',devolver:'Conferir devolução',previsao:'Atualizar previsão',ocorrencia:'Registrar ocorrência',enviar:'Enviar para calibração',receber:'Receber e documentar',analisar:'Análise e decisão técnica',laboratorio:'Novo laboratório',prepararPn:'Preparar retirada solicitada',confirmar:this.form.etapa==='REGISTRAR'?'Conferir e registrar movimentação':`Confirmar ${this.rotulo(this.form.etapa)}`} as any)[this.modal] || 'Confirmar operação';}
  async salvar(){
    if(this.modal==='secao'){await this.criarSecaoRapida();return;}
    if(this.exigeTerminalModal && !this.terminalPronto){this.erro='Use uma máquina pareada à Ferramentaria para registrar esta operação física.';return;}
    if(this.ocupado || (this.modal==='receber' && (this.lendoArquivo || !this.form.arquivoBase64 || this.arquivoErro)))return;this.ocupado=true;this.erro='';
    try {
      if(['cadastro','editar'].includes(this.modal) && !this.form.secaoId){this.erro='Selecione a seção do acervo.';return;}
      if(['cadastro','editar'].includes(this.modal) && this.form.exigeCalibracao && criterioProvisorio(this.form.criterio)) {this.erro='Substitua o texto de teste por um critério técnico definido pela empresa.';return;}
      if(this.modal==='analisar' && this.form.aprovada && criterioProvisorio(this.selecionado?.ferramenta.criterio)){this.erro='Revise o critério de aceitação no cadastro antes de aprovar esta calibração.';return;}
      const id=this.selecionado?.ferramenta.id;
      if(this.modal==='cadastro')await firstValueFrom(this.api.post('',this.form));
      if(this.modal==='editar')await firstValueFrom(this.api.put(`/${id}`,{ferramenta:this.form,justificativa:this.form.justificativa}));
      if(['devolver','previsao','ocorrencia'].includes(this.modal))await firstValueFrom(this.api.post(`/${id}/${this.modal}`,this.form));
      if(this.modal==='confirmar')await firstValueFrom(this.api.post(`/movimentos/${this.pendente!.movimento.id}/confirmar`,this.form));
      if(this.modal==='prepararPn')await firstValueFrom(this.api.post(`/movimentos/${this.pendente!.movimento.id}/preparar-solicitacao-pn`,this.form));
      if(this.modal==='enviar')await firstValueFrom(this.api.post(`/${id}/calibracoes`,this.form));
      if(this.modal==='receber')await firstValueFrom(this.api.post(`/calibracoes/${this.ciclo!.id}/receber`,this.form));
      if(this.modal==='analisar')await firstValueFrom(this.api.post(`/calibracoes/${this.ciclo!.id}/analisar`,this.form));
      if(this.modal==='laboratorio')await firstValueFrom(this.api.post('/laboratorios',{...this.form,consultaAcreditacao:this.form.consultaAcreditacao || null}));
      const devolucao=this.modal==='devolver';if(devolucao && id)this.remover(id);
      this.modal='';this.detalhes=undefined;await this.carregar(false);this.notificar('Operação registrada com sucesso.');this.ocupado=false;
      if(devolucao && this.modo==='DEVOLUCAO' && this.cesta.length)this.abrir('devolver',this.cesta[0]);else this.focar();
    }catch(e){this.falha(e);}finally{this.ocupado=false;}
  }
  async arquivo(event: Event){
    const input=event.target as HTMLInputElement;const file=input.files?.[0];if(!file)return;
    this.removerArquivo();
    if(file.size>10*1024*1024 || (file.type!=='application/pdf' && !(file.type==='' && /\.pdf$/i.test(file.name)))){this.arquivoErro='Selecione um certificado PDF de até 10 MB.';return;}
    const sequencia=this.arquivoSequencia,form=this.form;this.lendoArquivo=true;
    try {
      if(await file.slice(0,5).text()!=='%PDF-')throw new Error('PDF_INVALIDO');
      const data=await new Promise<string>((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result));r.onerror=reject;r.readAsDataURL(file);});
      if(sequencia!==this.arquivoSequencia || form!==this.form || this.modal!=='receber')return;
      this.form.arquivoNome=file.name;this.form.arquivoBase64=data.split(',')[1];this.arquivoTamanho=file.size;this.arquivoErro='';
    }catch(e){if(sequencia===this.arquivoSequencia)this.arquivoErro=e instanceof Error && e.message==='PDF_INVALIDO'?'O arquivo selecionado não possui uma assinatura PDF válida.':'Não foi possível ler o PDF. Selecione o arquivo novamente.';}
    finally{if(sequencia===this.arquivoSequencia)this.lendoArquivo=false;input.value='';}
  }
  removerArquivo(){this.arquivoSequencia++;this.form.arquivoNome='';this.form.arquivoBase64='';this.arquivoTamanho=0;this.arquivoErro='';this.lendoArquivo=false;if(this.certificadoInput)this.certificadoInput.nativeElement.value='';}
  get tamanhoArquivo(){return this.arquivoTamanho>=1024*1024?`${(this.arquivoTamanho/(1024*1024)).toFixed(1).replace('.',',')} MB`:`${Math.max(1,Math.round(this.arquivoTamanho/1024))} KB`;}
  async ver(i: ItemFerramenta){this.detalhes=i;this.eventos=[];this.impactos=[];this.de=i.ferramenta.ultimaCalibracao || '';this.ate=this.hoje();this.detalheCarregando=true;setTimeout(()=>this.drawer?.nativeElement.querySelector<HTMLElement>('button')?.focus());
    try{this.eventos=await firstValueFrom(this.api.get<Evento[]>(`/${i.ferramenta.id}/historico`));}catch(e){this.falha(e);}finally{this.detalheCarregando=false;}}
  async investigar(){if(!this.detalhes)return;this.detalheCarregando=true;try{this.impactos=await firstValueFrom(this.api.get<any[]>(`/${this.detalhes.ferramenta.id}/impacto?de=${this.de}&ate=${this.ate}`));if(!this.impactos.length)this.notificar('Nenhuma custódia encontrada no período.');}catch(e){this.falha(e);}finally{this.detalheCarregando=false;}}
  async baixar(c: Calibracao){
    if(this.certificadosBaixando.has(c.id))return;
    this.certificadosBaixando.add(c.id);this.certificadoDownloadIniciado=undefined;
    try{const blob=await firstValueFrom(this.api.certificado(c.id));const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=`certificado-${String(c.certificado || c.id).replace(/[\\/:*?"<>|]/g,'-')}.pdf`;document.body.appendChild(a);a.click();a.remove();this.certificadoDownloadIniciado=c.id;setTimeout(()=>URL.revokeObjectURL(url),30000);}
    catch(e){this.falha(e);}finally{this.certificadosBaixando.delete(c.id);}
  }
  itemDoCiclo(c: Calibracao){return this.itens.find(i=>i.ferramenta.id===c.ferramentaId);}
  laboratorioNome(id: number){return this.contexto.laboratorios.find(l=>l.id===id)?.nome || 'Laboratório';}
  cicloAtrasado(c: Calibracao){return c.status==='EM_LABORATORIO' && c.retornoPrevisto<this.hoje();}
  async etiqueta(i: ItemFerramenta){
    try{const {default: JsBarcode}=await import('jsbarcode');const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');JsBarcode(svg,i.ferramenta.codigo,{format:'CODE128',height:55,width:2,fontSize:16,margin:12});const win=window.open('','_blank','width=600,height=400');if(!win){this.notificar('Permita a janela de impressão no navegador.',true);return;}win.document.title=`Etiqueta ${i.ferramenta.codigo}`;const style=win.document.createElement('style');style.textContent='@page{size:70mm 40mm;margin:2mm}body{font:12px Arial;text-align:center;margin:8px}svg{max-width:100%;height:90px}p{margin:4px}';win.document.head.append(style);win.document.body.append(svg);const p=win.document.createElement('p');p.textContent=i.ferramenta.descricao;win.document.body.append(p);win.focus();setTimeout(()=>win.print(),250);}catch{this.notificar('Não foi possível gerar a etiqueta. Verifique o código.',true);}
  }
  private falha(e: any){const mensagem=e?.error?.message || e?.error?.error;this.erro=(typeof mensagem==='string' && [400,409,422].includes(e?.status) && !mensagem.includes('Unable to find matching target resource method') ? mensagem : '') || (e?.status===0?'Sem conexão com o servidor. Confira a rede e tente novamente.':'Não foi possível concluir. Atualize e tente novamente.');this.notificar(this.erro,true);}
}
