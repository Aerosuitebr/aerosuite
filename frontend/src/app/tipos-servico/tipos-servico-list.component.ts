import { A11yModule } from '@angular/cdk/a11y';
import { CommonModule } from '@angular/common';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { PaginatorModule } from 'primeng/paginator';
import { SidebarModule } from 'primeng/sidebar';
import { ToastModule } from 'primeng/toast';
import { debounceTime, distinctUntilChanged, map } from 'rxjs';
import { extractApiErrorMessage } from '../core/backend-i18n-message.util';
import { LIST_ROWS_PER_PAGE_OPTIONS } from '../core/list-pagination.constants';
import { categoriasInspecao, TipoServico, TipoServicoCatalogo, TipoServicoCatalogoItem, TipoServicoService } from '../core/tipos-servico.service';
import { TranslationService } from '../core/translation.service';
import { PageHelpComponent } from '../shared/page-help/page-help.component';
import { CatalogoServicosNavComponent } from './catalogo-servicos-nav.component';
import { TipoServicoNewComponent } from './tipo-servico-new.component';

@Component({
  standalone: true,
  selector: 'app-tipos-servico-list',
  imports: [A11yModule, CommonModule, ReactiveFormsModule, ButtonModule, ConfirmDialogModule, PaginatorModule,
    SidebarModule, ToastModule, PageHelpComponent, CatalogoServicosNavComponent, TipoServicoNewComponent],
  providers: [ConfirmationService, MessageService],
  templateUrl: './tipos-servico-list.component.html',
  styleUrls: ['./servicos-complementares-list.component.scss', './tipos-servico-list.component.scss'],
})
export class TipoServicoListComponent implements OnInit {
  private readonly api = inject(TipoServicoService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly confirmacao = inject(ConfirmationService);
  private readonly mensagens = inject(MessageService);
  private readonly i18n = inject(TranslationService);
  private requisicao = 0;
  private selecionadoId?: number;
  private acionador?: HTMLElement;

  readonly busca = new FormControl('', { nonNullable: true });
  readonly tamanhosPagina = LIST_ROWS_PER_PAGE_OPTIONS;
  readonly filtros = [
    { id: 'todos', titulo: 'Total', rotulo: 'Todos', cor: 'todos', icone: 'pi-list' },
    { id: 'comChecklist', titulo: 'Com checklist', rotulo: 'Com checklist', cor: 'ativos', icone: 'pi-list-check' },
    { id: 'semChecklist', titulo: 'Sem checklist', rotulo: 'Sem checklist', cor: 'inativos', icone: 'pi-minus-circle' },
  ] as const;
  filtro: typeof this.filtros[number]['id'] = 'todos';
  catalogo?: TipoServicoCatalogo;
  carregando = false;
  falha = false;
  gavetaAberta = false;
  editandoId?: number;
  inativandoId?: number;

  ngOnInit(): void {
    this.busca.valueChanges.pipe(map(valor => valor.trim()), debounceTime(250), distinctUntilChanged(),
      takeUntilDestroyed(this.destroyRef)).subscribe(() => this.carregar(0));
    this.carregar();
  }

  get detalhes(): TipoServicoCatalogoItem | undefined {
    return this.catalogo?.items.find(item => item.tipo.id === this.selecionadoId) ?? this.catalogo?.items[0];
  }

  get vazio(): string {
    return this.busca.value.trim() || this.filtro !== 'todos'
      ? 'Nenhum tipo corresponde aos filtros.' : 'Nenhum tipo de serviço cadastrado.';
  }

  carregar(page = this.catalogo?.page ?? 0, size = this.catalogo?.size ?? this.tamanhosPagina[0]): void {
    const requisicao = ++this.requisicao;
    this.carregando = true;
    this.falha = false;
    this.api.catalogo(page, size, this.busca.value.trim(), this.filtro === 'todos' ? undefined : this.filtro === 'comChecklist')
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: catalogo => {
          if (requisicao !== this.requisicao) return;
          if (!catalogo.items.length && page > 0) {
            this.carregar(Math.max(0, Math.ceil(catalogo.totalElements / size) - 1), size);
            return;
          }
          this.catalogo = catalogo;
          this.carregando = false;
        },
        error: () => {
          if (requisicao !== this.requisicao) return;
          this.falha = true;
          this.carregando = false;
        },
      });
  }

  filtrar(filtro: typeof this.filtro): void {
    if (filtro === this.filtro) return;
    this.filtro = filtro;
    this.carregar(0);
  }

  selecionar(item: TipoServicoCatalogoItem, painel: HTMLElement): void {
    this.selecionadoId = item.tipo.id;
    if (matchMedia('(max-width: 740px)').matches) painel.focus();
  }

  navegarComTeclado(evento: KeyboardEvent, indice: number, lista: HTMLElement, busca: HTMLElement): void {
    const botoes = lista.querySelectorAll<HTMLButtonElement>('button');
    const destinos: Record<string, number> = { ArrowUp: indice - 1, ArrowDown: indice + 1, Home: 0, End: botoes.length - 1 };
    const destino = destinos[evento.key];
    if (destino === undefined) return;
    evento.preventDefault();
    if (destino < 0) busca.focus();
    else if (botoes[destino]) {
      this.selecionadoId = this.catalogo?.items[destino]?.tipo.id;
      botoes[destino].focus();
    }
  }

  rotuloCategoria(categoria: string): string {
    return categoriasInspecao.find(item => item.id === categoria)?.nome ?? categoria;
  }

  abrirEditor(id: number | undefined, acionador: HTMLElement): void {
    this.editandoId = id;
    this.acionador = acionador;
    this.gavetaAberta = true;
  }

  fecharEditor(salvando = false, evento?: Event): void {
    evento?.stopPropagation();
    if (!salvando) this.gavetaAberta = false;
  }

  restaurarFoco(novo: HTMLElement): void {
    (this.acionador?.isConnected ? this.acionador : novo).focus();
    this.acionador = undefined;
  }

  recarregarAposSalvar(id: number): void {
    this.selecionadoId = id;
    this.gavetaAberta = false;
    this.carregar();
  }

  confirmarInativacao(tipo: TipoServico): void {
    const id = tipo.id;
    if (id == null || this.inativandoId != null) return;
    this.confirmacao.confirm({
      key: 'inativar-tipo-servico',
      header: 'Inativar tipo de serviço',
      message: 'Inativar “' + tipo.nome + '” para novas ordens de serviço?',
      acceptLabel: 'Inativar',
      rejectLabel: 'Cancelar',
      accept: () => {
        this.inativandoId = id;
        this.api.delete(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
          next: () => {
            this.inativandoId = undefined;
            this.mensagens.add({ severity: 'success', summary: 'Tipo de serviço inativado' });
            this.carregar();
          },
          error: erro => {
            this.inativandoId = undefined;
            this.mensagens.add({ severity: 'error', summary: 'Falha ao inativar',
              detail: extractApiErrorMessage(erro, this.i18n) });
          },
        });
      },
    });
  }
}
