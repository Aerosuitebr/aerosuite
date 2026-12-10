import { afterNextRender, Component, EventEmitter, Injector, Input, OnInit, Output, inject } from '@angular/core';
import { CommonModule, DOCUMENT } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { MessageService } from 'primeng/api';
import { PageHeroComponent } from '../shared/page-hero/page-hero.component';
import { TranslationService } from '../core/translation.service';
import { toastKey } from '../core/toast-i18n.util';
import { extractApiErrorMessage } from '../core/backend-i18n-message.util';
import { Fabricante, FabricanteService } from '../core/fabricantes.service';
import { categoriasInspecao, ItemObrigatorio, TipoServicoService } from '../core/tipos-servico.service';

@Component({
  selector: 'app-tipo-servico-new',
  standalone: true,
  imports: [CommonModule, FormsModule, ButtonModule, InputTextModule, PageHeroComponent],
  template: `
    <div class="as-page cadastro">
      <app-page-hero *ngIf="!embutido" variant="sky"
        [kicker]="tipoServicoId ? 'Editar tipo de serviço' : 'Novo tipo de serviço'"
        [title]="nome.trim() || (tipoServicoId ? 'Tipo de serviço' : 'Novo cadastro')"
        [subtitle]="modo === 'checklist' ? 'Tipo com checklist obrigatório' : 'Tipo sem checklist'"
        titleIcon="pi-wrench" [hasActions]="!carregando">
        <div actions class="metricas">
          <div *ngIf="tipoServicoId && !criandoVariante"><small>Status</small><strong>Ativo</strong></div>
          <ng-container *ngIf="modo === 'checklist'">
            <div><small>Fabricante</small><strong>{{ nomeFabricante }}</strong></div>
            <div><small>Itens obrigatórios</small><strong>{{ itens.length }}</strong></div>
            <div><small>Referências</small><strong>{{ contarCategoria('BOLETIM') }} Boletins · {{ contarCategoria('DIRETRIZ') }} ADs/DAs</strong></div>
          </ng-container>
        </div>
      </app-page-hero>

      <p *ngIf="carregando" role="status">Carregando tipo de serviço…</p>
      <form *ngIf="!carregando" class="editor" (ngSubmit)="salvar()">
        <div class="principal">
          <section class="painel">
            <h2>Dados do serviço</h2>
            <label class="campo" for="nome">Nome do tipo de serviço</label>
            <input pInputText id="nome" name="nome" class="entrada" [maxLength]="limiteNome"
              [(ngModel)]="nome" placeholder="Ex.: Inspeção de 100 horas" required aria-describedby="erro-nome">
            <small id="erro-nome" class="erro" *ngIf="enviado && (!nome.trim() || nome.trim().length > limiteNome)">
              Informe um nome com até {{ limiteNome }} caracteres.
            </small>
            <label class="campo" for="tipo-descricao">Descrição <small>opcional</small></label>
            <textarea id="tipo-descricao" name="descricaoTipo" class="entrada" maxlength="500" rows="3"
              [(ngModel)]="descricao"></textarea>

            <fieldset class="modos">
              <legend>Como a OS será executada?</legend>
              <div class="opcoes">
                <label class="modo" [class.selecionado]="modo === 'livre'">
                  <input type="radio" name="modo" value="livre" [ngModel]="modo" (ngModelChange)="alterarModo($event)">
                  <i class="pi pi-file modo-icone" aria-hidden="true"></i>
                  <span>Sem checklist</span>
                </label>
                <label class="modo" [class.selecionado]="modo === 'checklist'">
                  <input type="radio" name="modo" value="checklist" [ngModel]="modo" (ngModelChange)="alterarModo($event)">
                  <i class="pi pi-list-check modo-icone" aria-hidden="true"></i>
                  <span>Com checklist</span>
                </label>
              </div>
            </fieldset>
            <p class="aviso" *ngIf="criandoVariante">
              Este tipo é compartilhado. Ao salvar, o sistema criará uma variante para o fabricante selecionado.
            </p>
            <p class="aviso" *ngIf="modo === 'livre' && tinhaChecklist">
              Ao salvar, o tipo deixará de incluir checklist em novas OS. As listas já aplicadas continuam nas respectivas ordens.
            </p>
          </section>

          <section *ngIf="modo === 'checklist'" class="painel">
            <div class="painel-topo">
              <div>
                <h2>Checklist obrigatório</h2>
                <p>Inclua os serviços, boletins e diretrizes aplicáveis à inspeção.</p>
              </div>
            </div>
            <div class="progresso-editor">
              <div><strong>{{ itensPreenchidos }} de {{ itens.length }} configurados</strong><span>{{ percentualConfigurado }}%</span></div>
              <progress aria-label="Progresso da configuração dos itens" [value]="itensPreenchidos" [max]="itens.length || 1"></progress>
            </div>

            <label class="campo" for="fabricante">Fabricante</label>
            <select id="fabricante" name="fabricante" class="entrada" [(ngModel)]="fabricanteId"
              [disabled]="fabricanteBloqueado || carregandoFabricantes" required>
              <option [ngValue]="null">{{ carregandoFabricantes ? 'Carregando fabricantes…' : 'Selecione o fabricante' }}</option>
              <option *ngIf="fabricanteBloqueado && !fabricanteSelecionado" [ngValue]="fabricanteId">{{ nomeFabricante }}</option>
              <option *ngFor="let fabricante of fabricantes" [ngValue]="fabricante.id">{{ fabricante.nome }}</option>
            </select>
            <small class="erro" *ngIf="enviado && fabricanteId == null">Selecione o fabricante do checklist.</small>
            <p class="erro" *ngIf="erroFabricantes" role="alert">
              {{ erroFabricantes }}
              <button pButton type="button" class="p-button-text" label="Tentar novamente" (click)="carregarFabricantes()"></button>
            </p>

            <div class="ferramentas-itens" *ngIf="itens.length">
              <label class="sr-only" for="buscar-item">Procurar item</label>
              <input pInputText id="buscar-item" type="search" class="entrada" placeholder="Procurar item por descrição ou referência"
                [ngModel]="buscaItem" (ngModelChange)="filtrarItens($event, filtroItem)" name="buscaItem">
              <div class="filtros-itens" role="group" aria-label="Categoria do item">
                <button type="button" [attr.aria-pressed]="filtroItem === 'todos'" (click)="filtrarItens(buscaItem, 'todos')">
                  Todos <span>{{ itens.length }}</span>
                </button>
                <button type="button" *ngFor="let categoria of categorias" [attr.aria-pressed]="filtroItem === categoria.id"
                  (click)="filtrarItens(buscaItem, categoria.id)">{{ categoriaCurta(categoria.id) }} <span>{{ contarCategoria(categoria.id) }}</span></button>
              </div>
              <p *ngIf="!itensVisiveis.length" role="status">Nenhum item corresponde à busca e ao filtro.</p>
            </div>

            <div class="itens">
              <section class="item" *ngFor="let linha of itensVisiveis; trackBy: identificarItem" [class.expandido]="itemAberto === linha.item">
                <div class="item-topo">
                  <ng-container *ngTemplateOutlet="cabecalhoItem; context: {item: linha.item, i: linha.indice}"></ng-container>
                  <div class="atalhos">
                    <button pButton type="button" class="p-button-text" icon="pi pi-pencil" title="Editar item"
                      [attr.aria-label]="'Editar item ' + (linha.indice + 1)" (click)="abrirDescricao(linha.item, linha.indice)"></button>
                    <button pButton type="button" class="p-button-text" icon="pi pi-eye" title="Visualizar item"
                      [attr.aria-label]="'Visualizar item ' + (linha.indice + 1)" (click)="visualizarItem(linha.item)"></button>
                    <button pButton type="button" class="p-button-text p-button-danger" icon="pi pi-trash" title="Excluir item"
                      [attr.aria-label]="'Excluir item ' + (linha.indice + 1)" (click)="solicitarExclusao(linha.item, linha.indice)"></button>
                  </div>
                </div>
                <ng-container *ngTemplateOutlet="corpoItem; context: {item: linha.item, i: linha.indice}"></ng-container>
              </section>
            </div>
            <ng-template #cabecalhoItem let-item="item" let-i="i">
                <button type="button" class="item-cabecalho" [id]="'item-' + i"
                  [attr.aria-expanded]="itemAberto === item" [attr.aria-controls]="'campos-item-' + i"
                  (click)="alternarItem(item)">
                  <i [class]="itemAberto === item ? 'pi pi-chevron-down' : 'pi pi-chevron-right'" aria-hidden="true"></i>
                  <span class="item-texto">
                    <strong>Item {{ i + 1 }} · {{ categoriaCurta(item.categoria) }}</strong>
                    <span>{{ item.descricao.trim() || 'Descrição ou referência pendente' }}</span>
                  </span>
                  <span class="item-status" [class.item-ok]="itemConfigurado(item)" [class.item-pendente]="!itemConfigurado(item)">
                    <i [class]="itemConfigurado(item) ? 'pi pi-check-circle' : 'pi pi-exclamation-circle'" aria-hidden="true"></i>
                    {{ itemConfigurado(item) ? 'Configurado' : 'Descrição pendente' }}
                  </span>
                </button>
            </ng-template>
            <ng-template #corpoItem let-item="item" let-i="i">
                <div class="item-corpo" [id]="'campos-item-' + i" [hidden]="itemAberto !== item" role="group" [attr.aria-label]="'Item ' + (i + 1)">
                  <ng-container *ngIf="itemAberto === item">
                  <ng-container *ngIf="modoItem === 'editar'; else descricaoCompleta">
                  <label class="campo" [for]="'categoria-' + i">Categoria</label>
                  <select class="entrada" [id]="'categoria-' + i" [name]="'categoria-' + i" [(ngModel)]="item.categoria">
                    <option *ngFor="let categoria of categorias" [ngValue]="categoria.id">{{ categoria.nome }}</option>
                  </select>
                  <label class="campo" [for]="'descricao-' + i">Descrição ou referência</label>
                  <textarea class="entrada" [id]="'descricao-' + i" [name]="'descricao-' + i" [(ngModel)]="item.descricao"
                    rows="3" maxlength="2000" required placeholder="Descreva o serviço ou informe a referência técnica"></textarea>
                  <small class="erro" *ngIf="enviado && !itemConfigurado(item)">Preencha a descrição com até 2.000 caracteres.</small>
                  </ng-container>
                  <ng-template #descricaoCompleta>
                    <p class="descricao-completa">{{ item.descricao.trim() || 'Descrição pendente' }}</p>
                  </ng-template>
                  <div class="acoes-item" *ngIf="itemParaExcluir !== item; else confirmarExclusao">
                    <button pButton type="button" class="p-button-text" icon="pi pi-copy" label="Duplicar item" (click)="duplicarItem(i)"></button>
                  </div>
                  <ng-template #confirmarExclusao>
                    <div class="acoes-item" role="group" [attr.aria-label]="'Confirmar exclusão do item ' + (i + 1)">
                      <span>Excluir este item do checklist?</span>
                      <button pButton type="button" class="p-button-text" label="Manter item" (click)="itemParaExcluir = null"></button>
                      <button pButton type="button" class="p-button-danger" [id]="'confirmar-item-' + i" label="Confirmar exclusão" (click)="excluirItem(i)"></button>
                    </div>
                  </ng-template>
                  </ng-container>
                </div>
            </ng-template>
            <small class="erro" *ngIf="enviado && !itens.length">Adicione pelo menos um item obrigatório.</small>
            <button pButton type="button" id="adicionar-item" class="p-button-outlined adicionar" icon="pi pi-plus" label="Adicionar item ao checklist"
              (click)="adicionarItem()"></button>
          </section>
        </div>

        <aside class="painel resumo" aria-label="Resumo da configuração">
          <div class="resumo-topo">
            <h2>Resumo da configuração</h2>
            <strong role="status" [class.valido]="!pendencia">
              <i [class]="pendencia ? 'pi pi-info-circle' : 'pi pi-check-circle'" aria-hidden="true"></i>
              {{ pendencia ? 'Configuração incompleta' : 'Configuração válida' }}
            </strong>
          </div>
          <span class="contagem" [class.ativo]="modo === 'checklist'"><i [class]="modo === 'checklist' ? 'pi pi-check' : 'pi pi-file'" aria-hidden="true"></i>
            {{ modo === 'checklist' ? 'Com checklist' : 'Sem checklist' }}</span>
          <ng-container *ngIf="modo === 'checklist'">
            <div class="resumo-destaque">
              <span>Total de itens</span><strong>{{ itens.length }}</strong>
            </div>
            <ul class="validacao">
              <li [class.valido]="fabricanteId != null"><i [class]="fabricanteId != null ? 'pi pi-check-circle' : 'pi pi-exclamation-circle'" aria-hidden="true"></i>
                {{ fabricanteId != null ? 'Fabricante definido' : 'Fabricante a selecionar' }}</li>
              <li [class.valido]="itens.length && itensPreenchidos === itens.length"><i [class]="itens.length && itensPreenchidos === itens.length ? 'pi pi-check-circle' : 'pi pi-exclamation-circle'" aria-hidden="true"></i>
                {{ itensPreenchidos }} de {{ itens.length }} itens configurados</li>
            </ul>
            <div class="resumo-grupos">
              <div *ngFor="let categoria of categorias">
                <h3>{{ categoriaCurta(categoria.id) }} <span>{{ contarCategoria(categoria.id) }}</span></h3>
              </div>
            </div>
          </ng-container>
          <p class="prontidao" role="status" [class.pronto]="!pendencia">
            <i [class]="pendencia ? 'pi pi-info-circle' : 'pi pi-check-circle'" aria-hidden="true"></i>
            {{ pendencia || 'Pronto para salvar' }}
          </p>
        </aside>
        <footer class="barra-acoes">
          <div class="barra-status">
            <p class="aviso erro retorno" *ngIf="erroSalvar; else estado" role="alert">{{ erroSalvar }}</p>
            <ng-template #estado><span>{{ alteracoesPendentes ? 'Alterações pendentes' : (tipoServicoId ? 'Sem alterações pendentes' : 'Novo cadastro') }}</span></ng-template>
          </div>
          <div class="acoes">
            <button pButton type="button" class="p-button-outlined" label="Cancelar" (click)="cancelar()" [disabled]="salvando"></button>
            <button pButton type="submit" icon="pi pi-save" [label]="criandoVariante ? 'Salvar variante' : 'Salvar tipo de serviço'"
              [loading]="salvando" [disabled]="salvando"></button>
          </div>
        </footer>
      </form>
    </div>
  `,
  styles: [`
    .cadastro { max-width: 1200px; margin-inline: auto; padding: clamp(1rem, 3vw, 2rem); }
    .acoes { display: flex; flex-wrap: wrap; gap: .75rem; }
    .metricas { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: .45rem; max-width: 25rem; }
    .metricas div { display: grid; gap: .18rem; border: 1px solid #ffffff42; background: #ffffff16; border-radius: .65rem; padding: .45rem .65rem; font-size: .83rem; }
    .metricas small { font-size: .7rem; color: #d9e9f7; }
    .editor { display: grid; grid-template-columns: minmax(0, 2fr) minmax(15rem, 1fr); align-items: start; gap: 1.25rem; margin-top: 1.5rem; }
    .principal { display: grid; gap: 1.25rem; min-width: 0; }
    .painel { background: var(--surface-card); color: var(--text-color); border: 1px solid var(--surface-border); border-radius: 1rem; padding: clamp(1rem, 2.5vw, 1.5rem); }
    h2 { margin: 0 0 1rem; font-size: 1.2rem; }
    p, .modo small { color: var(--text-color-secondary); line-height: 1.45; }
    .campo { display: block; margin: .8rem 0 .35rem; font-weight: 600; }
    .entrada { width: 100%; min-height: 2.7rem; border-radius: .55rem; font: inherit; color: var(--text-color); background: color-mix(in srgb, var(--surface-card) 55%, var(--surface-ground)); border: 1px solid var(--surface-300); padding: .6rem .75rem; transition: border-color .2s, box-shadow .2s; }
    .entrada:hover:not(:disabled) { border-color: var(--blue-400, #58a6ff); }
    .entrada:focus-visible { border-color: var(--primary-color); box-shadow: 0 0 0 4px color-mix(in srgb, var(--primary-color) 22%, transparent); outline: none; }
    button:focus-visible, .modo input:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; }
    textarea { resize: vertical; }
    fieldset { min-width: 0; }
    .modos { padding: 0; margin: 1.35rem 0 0; border: 0; }
    legend { font-weight: 650; padding: 0; }
    .opcoes { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: .25rem; margin-top: .55rem; padding: .25rem; border: 1px solid var(--surface-border); border-radius: .75rem; background: var(--surface-ground); }
    .modo { display: flex; position: relative; gap: .4rem; align-items: center; justify-content: center; text-align: center; min-height: 42px;
      padding: .4rem; border: 1px solid transparent; border-radius: .55rem; cursor: pointer; font-size: .88rem; font-weight: 650; }
    .modo input, .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
    .modo:focus-within { outline: 2px solid var(--primary-color); outline-offset: 1px; }
    .modo-icone { color: var(--primary-color); }
    .modo:hover { background: var(--surface-hover); }
    .modo.selecionado { border-color: var(--primary-color); background: var(--surface-card); box-shadow: 0 2px 6px #17255419; }
    .painel-topo { display: flex; justify-content: space-between; align-items: center; gap: .75rem; }
    .painel-topo h2, .painel-topo p { margin: 0; }
    .painel-topo p { margin-top: .35rem; }
    .contagem { display: inline-block; padding: .3rem .65rem; border-radius: 1rem; background: var(--surface-100); font-size: .85rem; font-weight: 600; white-space: nowrap; }
    .contagem.ativo { border: 1px solid var(--primary-color); background: var(--surface-card); }
    .progresso-editor { margin-top: .85rem; padding: .7rem .8rem; border-radius: .65rem; background: var(--surface-ground); }
    .progresso-editor div { display: flex; justify-content: space-between; gap: .5rem; font-size: .85rem; }
    .progresso-editor progress { display: block; width: 100%; margin-top: .4rem; accent-color: var(--primary-color); }
    .ferramentas-itens { margin-top: 1rem; }
    .filtros-itens { display: flex; flex-wrap: wrap; gap: .4rem; margin-top: .55rem; }
    .filtros-itens button { min-height: 36px; padding: .35rem .5rem; border: 1px solid var(--surface-border); border-radius: .5rem;
      background: var(--surface-card); color: var(--text-color); font: inherit; font-size: .8rem; cursor: pointer; }
    .filtros-itens button[aria-pressed='true'] { border-color: var(--primary-color); font-weight: 700; background: var(--surface-ground); }
    .filtros-itens button span { margin-inline-start: .2rem; color: var(--text-color-secondary); }
    .itens { display: grid; gap: .5rem; margin-top: 1rem; }
    .item { min-width: 0; border: 1px solid var(--surface-border); border-radius: .7rem; background: var(--surface-card); }
    .item.expandido { border-color: var(--primary-color); }
    .item-topo { display: flex; min-width: 0; align-items: center; gap: .25rem; padding-inline-end: .25rem; }
    .item-cabecalho { min-width: 0; }
    .item-cabecalho { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: .65rem; width: 100%; padding: .65rem .85rem; border: 0; border-radius: inherit; text-align: start; background: transparent; color: var(--text-color); font: inherit; cursor: pointer; }
    .item-cabecalho:hover { background: var(--surface-hover); }
    .item-texto strong, .item-texto span { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
    .item-texto span { color: var(--text-color-secondary); font-size: .88rem; margin-top: .15rem; }
    .item-status { display: inline-flex; align-items: center; gap: .25rem; font-size: .75rem; font-weight: 650; }
    .atalhos { display: flex; flex: 0 0 auto; }
    .atalhos button { width: 37px; height: 40px; }
    .item-ok, .pronto i { color: var(--green-600, #16834a); }
    .item-pendente { color: var(--orange-600, #b45309); }
    .item-corpo { padding: .35rem .85rem .8rem; border-top: 1px solid var(--surface-border); animation: abrir-item .18s ease-out; }
    .item-corpo[hidden] { display: none; }
    .descricao-completa { white-space: pre-wrap; overflow-wrap: anywhere; padding: .45rem; }
    .acoes-item { display: flex; align-items: center; flex-wrap: wrap; justify-content: flex-end; gap: .35rem; margin-top: .6rem; }
    .adicionar { margin-top: .8rem; width: 100%; justify-content: center; min-height: 2.8rem; border-style: dashed; }
    .resumo { position: sticky; top: 1rem; border-color: color-mix(in srgb, var(--primary-color) 35%, var(--surface-border));
      box-shadow: 0 5px 18px #17255414; }
    .resumo-topo { margin-bottom: .65rem; }
    .resumo-topo h2 { margin-bottom: .45rem; }
    .resumo-topo strong { display: inline-flex; gap: .35rem; align-items: center; padding: .35rem .55rem; border-radius: .5rem; background: #fff1d6; color: #794400; font-size: .85rem; }
    .resumo-topo strong.valido { background: #e5f7eb; color: #165b36; }
    .resumo-destaque { display: flex; justify-content: space-between; align-items: center; gap: .75rem; margin-top: .9rem; padding: .65rem .8rem; border-radius: .65rem; background: color-mix(in srgb, var(--primary-color) 11%, var(--surface-card)); }
    .resumo-destaque strong { font-size: 2rem; line-height: 1; color: var(--primary-color); }
    .resumo-grupos h3 { display: flex; justify-content: space-between; gap: .7rem; padding: .5rem 0;
      border-top: 1px solid var(--surface-border); margin: 0; font-size: .9rem; }
    .validacao { padding: 0; margin: .65rem 0; list-style: none; font-size: .86rem; }
    .validacao li { display: flex; gap: .4rem; align-items: baseline; padding: .3rem 0; }
    .validacao i { color: var(--orange-600, #b45309); }
    .validacao .valido i { color: var(--green-600, #16834a); }
    .prontidao { display: flex; gap: .5rem; align-items: baseline; margin: .65rem 0 0; padding: .55rem; border-radius: .5rem; background: var(--surface-ground); font-size: .9rem; }
    .prontidao.pronto { font-weight: 650; }
    .barra-acoes { grid-column: 1 / -1; position: sticky; bottom: 0; z-index: 3; display: flex; justify-content: space-between; align-items: center; gap: .6rem 1rem; padding: .75rem 1rem; border: 1px solid var(--surface-border); border-radius: .8rem; background: var(--surface-card); box-shadow: 0 -5px 20px #17255424; }
    .barra-status { font-weight: 600; }
    .aviso { border-inline-start: 3px solid var(--primary-color); padding-inline-start: .75rem; margin-bottom: 0; }
    .erro { display: block; margin-top: .35rem; color: var(--red-600, #b42318); }
    .retorno { margin: 0; border-inline-start-color: currentColor; }
    @keyframes abrir-item { from { opacity: .6; transform: translateY(-3px); } to { opacity: 1; transform: translateY(0); } }
    @media (prefers-reduced-motion: reduce) { .modo, .entrada { transition: none; } .item-corpo { animation: none; } }
    @media (max-width: 760px) { .editor { grid-template-columns: 1fr; } .resumo { position: static; } .metricas { justify-content: flex-start; } }
    @media (max-width: 560px) {
      .item-topo { display: grid; }
      .item-status { grid-column: 2; }
      .atalhos { justify-self: end; }
      .painel-topo { align-items: flex-start; }
      .barra-acoes { align-items: flex-start; flex-direction: column; }
    }
  `]
})
export class TipoServicoNewComponent implements OnInit {
  @Input() embutido = false;
  @Input() idEdicao?: number;
  @Output() salvo = new EventEmitter<number>();
  @Output() fechar = new EventEmitter<void>();
  private readonly injector = inject(Injector);
  private readonly documento = inject(DOCUMENT);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(TipoServicoService);
  private readonly fabricantesApi = inject(FabricanteService);
  private readonly mensagens = inject(MessageService);
  private readonly i18n = inject(TranslationService);

  readonly categorias = categoriasInspecao;
  nome = '';
  descricao = '';
  modo: 'livre' | 'checklist' = 'livre';
  fabricanteId: number | null = null;
  fabricantes: Fabricante[] = [];
  itens: ItemObrigatorio[] = [];
  tipoServicoId: number | null = null;
  fabricanteBloqueado = false;
  tinhaChecklist = false;
  compartilhado = false;
  carregando = false;
  carregandoFabricantes = false;
  private fabricantesCarregados = false;
  salvando = false;
  enviado = false;
  erroFabricantes = '';
  erroSalvar = '';
  itemAberto: ItemObrigatorio | null = null;
  itemParaExcluir: ItemObrigatorio | null = null;
  modoItem: 'editar' | 'visualizar' = 'editar';
  buscaItem = '';
  filtroItem: ItemObrigatorio['categoria'] | 'todos' = 'todos';
  private estadoInicial = this.estadoAtual;

  get criandoVariante() { return this.compartilhado && this.modo === 'checklist'; }
  get limiteNome() { return this.compartilhado && this.modo === 'livre' ? 200 : 100; }
  get fabricanteSelecionado() { return this.fabricantes.find(fabricante => fabricante.id === this.fabricanteId); }
  get nomeFabricante() { return this.fabricanteSelecionado?.nome ?? (this.fabricanteId == null ? 'Fabricante a selecionar' : 'Fabricante ' + this.fabricanteId); }
  get itensPreenchidos() { return this.itens.filter(item => this.itemConfigurado(item)).length; }
  get percentualConfigurado() { return this.itens.length ? Math.round(100 * this.itensPreenchidos / this.itens.length) : 0; }
  get itensVisiveis() {
    const normalizar = (texto: string) => texto.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR');
    const termos = normalizar(this.buscaItem).trim().split(/\s+/).filter(Boolean);
    return this.itens.map((item, indice) => ({ item, indice })).filter(({ item, indice }) =>
      item === this.itemAberto || ((this.filtroItem === 'todos' || item.categoria === this.filtroItem)
        && termos.every(termo => normalizar('Item ' + (indice + 1) + ' ' + this.categoriaCurta(item.categoria)
          + ' ' + item.descricao).includes(termo))));
  }
  get alteracoesPendentes() { return this.estadoAtual !== this.estadoInicial; }
  private get estadoAtual() {
    return JSON.stringify([this.nome.trim(), this.descricao.trim(), this.modo,
      this.modo === 'checklist' ? this.fabricanteId : null,
      this.modo === 'checklist' ? this.itens.map(item => [item.categoria, item.descricao.trim()]) : []]);
  }

  get pendencia(): string {
    if (!this.nome.trim()) return 'Informe o nome do tipo de serviço.';
    if (this.nome.trim().toLocaleUpperCase('pt-BR').length > this.limiteNome) return 'Informe um nome com até ' + this.limiteNome + ' caracteres.';
    if (this.modo === 'livre') return '';
    if (this.fabricanteId == null) return 'Selecione o fabricante do checklist.';
    if (!this.itens.length) return 'Adicione pelo menos um item obrigatório.';
    const indice = this.itens.findIndex(item => !this.itemConfigurado(item));
    if (indice < 0) return '';
    return this.itens[indice].descricao.trim()
      ? 'Reduza a descrição do item ' + (indice + 1) + ' para até 2.000 caracteres.'
      : 'Preencha a descrição do item ' + (indice + 1) + '.';
  }

  ngOnInit() {
    const id = this.idEdicao ?? this.route.snapshot.paramMap.get('id');
    if (!id) {
      this.estadoInicial = this.estadoAtual;
      if (this.embutido) this.focar('nome');
      return;
    }
    this.tipoServicoId = Number(id);
    this.carregando = true;
    this.api.getById(this.tipoServicoId).subscribe({
      next: tipo => {
        this.nome = tipo.nome ?? '';
        this.descricao = tipo.descricao ?? '';
        this.compartilhado = !!tipo.compartilhado;
        this.fabricanteId = tipo.fabricanteId ?? null;
        this.fabricanteBloqueado = this.fabricanteId != null;
        this.itens = tipo.checklistObrigatorio ?? [];
        this.tinhaChecklist = this.itens.length > 0;
        this.modo = this.tinhaChecklist ? 'checklist' : 'livre';
        this.estadoInicial = this.estadoAtual;
        this.carregando = false;
        if (this.tinhaChecklist) this.carregarFabricantes();
        if (this.embutido) this.focar('nome');
      },
      error: () => {
        toastKey(this.mensagens, this.i18n, 'error', 'common.toast.error', 'tiposServico.new.toast.loadError');
        this.cancelar();
      }
    });
  }

  carregarFabricantes() {
    if (this.modo !== 'checklist' || this.fabricantesCarregados || this.carregandoFabricantes) return;
    this.carregandoFabricantes = true;
    this.erroFabricantes = '';
    this.fabricantesApi.list({ size: 1000, sort: 'nome,asc' }).subscribe({
      next: pagina => {
        this.fabricantes = pagina.items;
        this.fabricantesCarregados = true;
        this.carregandoFabricantes = false;
      },
      error: () => {
        this.erroFabricantes = 'Não foi possível carregar os fabricantes.';
        this.carregandoFabricantes = false;
      }
    });
  }

  alterarModo(modo: 'livre' | 'checklist') {
    this.modo = modo;
    this.erroSalvar = '';
    this.carregarFabricantes();
  }

  adicionarItem() {
    this.filtrarItens('', 'todos');
    const item: ItemObrigatorio = { categoria: 'INSPECAO', descricao: '' };
    this.itens.push(item);
    this.abrirDescricao(item, this.itens.length - 1);
  }

  alternarItem(item: ItemObrigatorio) {
    this.itemAberto = this.itemAberto === item ? null : item;
    this.itemParaExcluir = null;
    this.modoItem = 'editar';
  }

  filtrarItens(busca: string, filtro: typeof this.filtroItem) {
    this.buscaItem = busca;
    this.filtroItem = filtro;
    this.itemAberto = null;
    this.itemParaExcluir = null;
  }

  identificarItem(_indice: number, linha: {item: ItemObrigatorio}) { return linha.item; }
  itemConfigurado(item: ItemObrigatorio) {
    const tamanho = item.descricao.trim().length;
    return tamanho > 0 && tamanho <= 2000;
  }

  visualizarItem(item: ItemObrigatorio) {
    this.itemAberto = item;
    this.itemParaExcluir = null;
    this.modoItem = 'visualizar';
  }

  solicitarExclusao(item: ItemObrigatorio, indice: number) {
    this.visualizarItem(item);
    this.itemParaExcluir = item;
    this.focar('confirmar-item-' + indice);
  }

  duplicarItem(indice: number) {
    const { categoria, descricao } = this.itens[indice];
    const copia = { categoria, descricao };
    this.itens.splice(indice + 1, 0, copia);
    this.abrirDescricao(copia, indice + 1);
  }

  excluirItem(indice: number) {
    if (this.itens[indice] !== this.itemParaExcluir) return;
    this.itens.splice(indice, 1);
    this.itemAberto = null;
    this.itemParaExcluir = null;
    this.erroSalvar = '';
    const proximo = this.itensVisiveis.find(linha => linha.indice >= indice) ?? this.itensVisiveis.at(-1);
    this.focar(proximo ? 'item-' + proximo.indice : 'adicionar-item');
  }

  abrirDescricao(item: ItemObrigatorio, indice: number) {
    this.itemAberto = item;
    this.itemParaExcluir = null;
    this.modoItem = 'editar';
    this.focar('descricao-' + indice);
  }

  private focar(id: string) {
    afterNextRender(() => this.documento.getElementById(id)?.focus(), { injector: this.injector });
  }

  categoriaCurta(categoria: ItemObrigatorio['categoria']) {
    return { INSPECAO: 'Serviços de inspeção', BOLETIM: 'Boletins', DIRETRIZ: 'ADs/DAs' }[categoria];
  }

  contarCategoria(categoria: ItemObrigatorio['categoria']) {
    return this.itens.filter(item => item.categoria === categoria).length;
  }

  salvar() {
    if (this.carregando || this.salvando) return;
    this.enviado = true;
    this.erroSalvar = '';
    const nome = this.nome.trim().toLocaleUpperCase('pt-BR');
    const comChecklist = this.modo === 'checklist';
    if (this.pendencia) {
      this.erroSalvar = this.pendencia;
      const indice = this.itens.findIndex(item => !this.itemConfigurado(item));
      if (!nome || nome.length > this.limiteNome) this.focar('nome');
      else if (this.fabricanteId == null) this.focar('fabricante');
      else if (!this.itens.length) this.focar('adicionar-item');
      else if (indice >= 0) this.abrirDescricao(this.itens[indice], indice);
      return;
    }

    const dados = { nome, descricao: this.descricao.trim(), checklistObrigatorio: comChecklist ? this.itens : [],
      fabricanteId: comChecklist && !this.fabricanteBloqueado ? this.fabricanteId : null };
    const atualizar = this.tipoServicoId != null && !this.criandoVariante;
    const pedido = atualizar ? this.api.update(this.tipoServicoId!, dados) : this.api.create(dados);
    this.salvando = true;
    pedido.subscribe({
      next: tipo => {
        this.salvando = false;
        toastKey(this.mensagens, this.i18n, 'success', 'common.toast.success',
          atualizar ? 'tiposServico.new.toast.updateSuccess' : 'tiposServico.new.toast.createSuccess');
        if (this.embutido && tipo.id != null) this.salvo.emit(tipo.id);
        else this.cancelar();
      },
      error: erro => {
        this.salvando = false;
        this.erroSalvar = extractApiErrorMessage(erro, this.i18n, 'common.unknownError');
      }
    });
  }

  cancelar() {
    if (this.embutido) this.fechar.emit();
    else this.router.navigate(['/tipos-servico']);
  }
}

