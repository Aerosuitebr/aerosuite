import { CommonModule, DOCUMENT } from '@angular/common';
import { A11yModule } from '@angular/cdk/a11y';
import { HttpErrorResponse } from '@angular/common/http';
import { afterNextRender, Component, DestroyRef, inject, Injector, OnInit } from '@angular/core';
import { FormBuilder, FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { MessageService } from 'primeng/api';
import { ToastModule } from 'primeng/toast';
import { SidebarModule } from 'primeng/sidebar';
import { LocaleDateTimePipe } from '../core/locale/locale-datetime.pipe';
import { extractApiErrorMessage } from '../core/backend-i18n-message.util';
import { forkJoin } from 'rxjs';
import { FinalidadeServicoComplementar, ServicoComplementar, ServicosComplementaresService } from '../core/servicos-complementares.service';
import { TranslationService } from '../core/translation.service';
import { CatalogoServicosNavComponent } from './catalogo-servicos-nav.component';

interface FalhaCadastro {
  titulo: string;
  orientacao: string;
  permiteTentarNovamente?: boolean;
}

const filtrosCatalogo = [
  { id: 'todos', nome: 'Todos', tituloResumo: 'Total', icone: 'pi-list', vazio: 'Nenhum serviço cadastrado.' },
  { id: 'ativos', nome: 'Ativos', tituloResumo: 'Ativos', icone: 'pi-check-circle', vazio: 'Nenhum serviço está ativo no catálogo.' },
  { id: 'emUso', nome: 'Em uso', tituloResumo: 'Em uso', icone: 'pi-link', vazio: 'Nenhuma OS ativa utiliza serviços complementares.' },
  { id: 'inativos', nome: 'Inativos', tituloResumo: 'Inativos', icone: 'pi-pause-circle', vazio: 'Nenhum serviço está inativo no catálogo.' },
] as const;

@Component({
  standalone: true,
  imports: [A11yModule, CommonModule, ReactiveFormsModule, ButtonModule, ToastModule, SidebarModule, LocaleDateTimePipe, CatalogoServicosNavComponent],
  providers: [MessageService],
  templateUrl: './servicos-complementares-list.component.html',
  styleUrl: './servicos-complementares-list.component.scss',
})
export class ServicosComplementaresListComponent implements OnInit {
  private readonly api = inject(ServicosComplementaresService);
  private readonly i18n = inject(TranslationService);
  private readonly mensagens = inject(MessageService);
  private readonly documento = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly tempoRelativo = new Intl.RelativeTimeFormat('pt-BR', { numeric: 'auto' });
  finalidades: FinalidadeServicoComplementar[] = [];
  readonly nomeFinalidade = new FormControl('', { nonNullable: true });
  cadastrandoFinalidade = false;
  salvandoFinalidade = false;
  erroFinalidade = '';
  readonly form = inject(FormBuilder).nonNullable.group({
    nome: ['', [Validators.required, Validators.maxLength(120), Validators.pattern(/.*\S.*/)]],
    descricao: ['', Validators.maxLength(500)],
    finalidade: [''],
    ativo: [true],
  });
  catalogo: ServicoComplementar[] = [];
  readonly filtros = filtrosCatalogo;
  filtro: typeof filtrosCatalogo[number]['id'] = 'todos';
  busca = '';
  selecionadoId?: number;
  selecionandoDetalhes = false;
  private trocaDetalhes?: ReturnType<typeof setTimeout>;
  editandoId?: number;
  duplicando = false;
  gavetaAberta = false;
  private acionador?: HTMLElement;
  carregando = false;
  catalogoCarregado = false;
  salvando = false;
  falhaLista = false;
  erro?: FalhaCadastro;
  alterandoId?: number;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.trocaDetalhes));
  }

  ngOnInit(): void { this.carregar(); }

  get filtrados(): ServicoComplementar[] {
    const termo = this.busca.trim().toLocaleLowerCase('pt-BR');
    return this.catalogo.filter(item => {
      const correspondeAoFiltro = {
        todos: true,
        ativos: item.ativo,
        emUso: !!item.emUso,
        inativos: !item.ativo,
      }[this.filtro];
      return correspondeAoFiltro &&
        (item.nome + ' ' + (item.descricao ?? '')).toLocaleLowerCase('pt-BR').includes(termo);
    });
  }

  get resumo() {
    const ativos = this.catalogo.filter(item => item.ativo).length;
    return {
      todos: this.catalogo.length,
      ativos,
      emUso: this.catalogo.filter(item => item.emUso).length,
      inativos: this.catalogo.length - ativos,
    };
  }

  get mensagemSemResultados(): string {
    if (this.busca.trim()) return 'Nenhum serviço corresponde aos filtros.';
    return this.filtros.find(opcao => opcao.id === this.filtro)!.vazio;
  }
  get detalhes(): ServicoComplementar | undefined {
    const itens = this.filtrados;
    return itens.find(item => item.id === this.selecionadoId) ?? itens[0];
  }

  selecionar(item: ServicoComplementar, painel: HTMLElement): void {
    const mudouServico = this.detalhes?.id !== item.id;
    this.selecionadoId = item.id;
    if (matchMedia('(max-width: 740px)').matches) painel.focus();
    if (mudouServico && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      clearTimeout(this.trocaDetalhes);
      this.selecionandoDetalhes = true;
      this.trocaDetalhes = setTimeout(() => this.selecionandoDetalhes = false, 250);
    }
  }

  atualizadoHa(data: string): string {
    const dias = Math.max(0, Math.floor((Date.now() - Date.parse(data)) / 86_400_000));
    return this.tempoRelativo.format(-dias, 'day');
  }

  carregar(): void {
    this.carregando = true;
    this.falhaLista = false;
    forkJoin({ catalogo: this.api.listar(), finalidades: this.api.listarFinalidades() }).subscribe({
      next: ({ catalogo, finalidades }) => {
        this.catalogo = catalogo;
        this.finalidades = finalidades;
        this.catalogoCarregado = true;
        this.carregando = false;
      },
      error: () => { this.falhaLista = true; this.carregando = false; },
    });
  }

  abrirEditor(item: ServicoComplementar | undefined, acionador: HTMLElement): void {
    this.acionador = acionador;
    this.editandoId = item?.id;
    this.duplicando = false;
    this.form.reset({ nome: item?.nome ?? '', descricao: item?.descricao ?? '', finalidade: item?.finalidade ?? '', ativo: item?.ativo ?? true });
    this.erro = undefined;
    this.cadastrandoFinalidade = false;
    this.gavetaAberta = true;
  }

  duplicar(item: ServicoComplementar, acionador: HTMLElement): void {
    this.abrirEditor(undefined, acionador);
    this.duplicando = true;
    const nomes = new Intl.Collator('pt-BR', { sensitivity: 'base' });
    const nomeComSufixo = (numero: number) => {
      const sufixo = numero === 1 ? ' (cópia)' : ' (cópia ' + numero + ')';
      return item.nome.slice(0, 120 - sufixo.length).trimEnd() + sufixo;
    };
    let numero = 1;
    let nome = nomeComSufixo(numero);
    while (this.catalogo.some(servico => nomes.compare(servico.nome, nome) === 0)) {
      nome = nomeComSufixo(++numero);
    }
    this.form.setValue({ nome, descricao: item.descricao ?? '', finalidade: item.finalidade ?? '', ativo: item.ativo });
  }

  restaurarFoco(acaoPrincipal: HTMLElement): void {
    (this.acionador?.isConnected ? this.acionador : acaoPrincipal).focus();
    this.acionador = undefined;
  }

  focarEditor(): void {
    this.documento.getElementById('complementar-nome')?.focus();
  }

  protegerEnvio(evento: Event): void {
    if (this.salvando || this.salvandoFinalidade) evento.stopPropagation();
  }

  abrirCadastroFinalidade(): void {
    this.nomeFinalidade.reset();
    this.erroFinalidade = '';
    this.cadastrandoFinalidade = true;
    afterNextRender(() => this.documento.getElementById('complementar-nova-finalidade')?.focus(),
      { injector: this.injector });
  }

  cancelarCadastroFinalidade(): void {
    this.cadastrandoFinalidade = false;
    this.documento.getElementById('complementar-finalidade')?.focus();
  }

  salvarFinalidade(): void {
    const nome = this.nomeFinalidade.value.trim();
    if (!nome || this.salvandoFinalidade) return;
    this.salvandoFinalidade = true;
    this.erroFinalidade = '';
    this.api.criarFinalidade(nome).subscribe({
      next: finalidade => {
        this.finalidades = [...this.finalidades, finalidade];
        this.form.controls.finalidade.setValue(finalidade.id);
        this.salvandoFinalidade = false;
        this.cancelarCadastroFinalidade();
      },
      error: (erro: HttpErrorResponse) => {
        this.salvandoFinalidade = false;
        this.erroFinalidade = erro.status === 409
          ? 'Já existe uma finalidade com esse nome.'
          : 'Não foi possível cadastrar a finalidade. Confira o nome e tente novamente.';
      },
    });
  }

  salvar(nome: HTMLInputElement): void {
    if (this.salvando || this.cadastrandoFinalidade || this.alterandoId != null) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      nome.focus();
      return;
    }
    this.salvando = true;
    this.erro = undefined;
    const dados = this.form.getRawValue();
    const id = this.editandoId;
    this.api.salvar({ ...dados, finalidade: dados.finalidade || null }, id).subscribe({
      next: item => {
        this.salvando = false;
        this.gavetaAberta = false;
        this.selecionadoId = item.id;
        this.busca = '';
        this.filtro = 'todos';
        this.mensagens.add({
          severity: 'success',
          summary: id == null ? 'Serviço cadastrado com sucesso' : 'Serviço atualizado',
          detail: item.ativo ? 'Disponível para seleção nas ordens de serviço.' : 'Salvo como inativo.',
        });
        this.carregar();
      },
      error: (e: HttpErrorResponse) => {
        this.salvando = false;
        this.erro = this.falhaAoSalvar(e);
      },
    });
  }

  private falhaAoSalvar(erro: HttpErrorResponse): FalhaCadastro {
    switch (erro.status) {
      case 0:
        return { titulo: 'Conexão indisponível', orientacao: 'Verifique a conexão com o sistema e tente novamente.', permiteTentarNovamente: true };
      case 400:
      case 422:
        return { titulo: 'Revise os dados do serviço', orientacao: 'Confira o nome e a descrição. Use até 120 caracteres no nome e 500 na descrição.' };
      case 401:
        return { titulo: 'Sessão expirada', orientacao: 'Entre novamente no sistema. Copie os dados preenchidos antes de sair desta tela.' };
      case 403:
        return { titulo: 'Seu perfil não pode salvar este serviço', orientacao: 'Solicite a permissão de gerenciar Tipos de Serviço ao administrador.' };
      case 404:
        return { titulo: 'Serviço indisponível para edição', orientacao: 'Atualize o catálogo e confirme se o serviço ainda está disponível.' };
      case 409:
        return { titulo: 'Já existe um serviço com esse nome', orientacao: 'Use outro nome ou encontre o serviço no catálogo para editá-lo.' };
      default:
        return { titulo: 'Não foi possível confirmar o salvamento', orientacao: 'Confira se o serviço apareceu no catálogo. Se ainda estiver ausente, tente novamente.', permiteTentarNovamente: true };
    }
  }

  alternarDisponibilidade(item: ServicoComplementar): void {
    if (this.salvando || this.alterandoId != null || this.carregando) return;
    this.alterandoId = item.id;
    this.api.atualizarDisponibilidade(item.id, !item.ativo).subscribe({
      next: salvo => {
        this.alterandoId = undefined;
        if (this.editandoId === salvo.id) this.form.controls.ativo.setValue(salvo.ativo);
        this.mensagens.add({
          severity: 'success',
          summary: salvo.ativo ? 'Serviço reativado' : 'Serviço inativado',
          detail: salvo.ativo ? 'Disponível para novas ordens de serviço.' : 'Os vínculos já salvos foram preservados.',
        });
        this.carregar();
      },
      error: e => {
        this.alterandoId = undefined;
        this.mensagens.add({ severity: 'error', summary: 'Falha ao alterar a disponibilidade',
          detail: extractApiErrorMessage(e, this.i18n) });
      },
    });
  }

  porId(_indice: number, item: ServicoComplementar): number { return item.id; }
}
