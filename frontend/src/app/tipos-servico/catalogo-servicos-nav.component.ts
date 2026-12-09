import { Component, inject } from '@angular/core';
import { ActivatedRoute, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { TranslatePipe } from '../core/translate.pipe';

@Component({
  selector: 'app-catalogo-servicos-nav',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, TranslatePipe],
  template: `
    <nav [attr.aria-label]="'catalogo.nav.aria' | translate" [class.complementares]="naRotaComplementares"
      [class.entrada-animada]="mudouDeCatalogo">
      <a routerLink="/tipos-servico" routerLinkActive="ativo" [routerLinkActiveOptions]="{ exact: true }"
        ariaCurrentWhenActive="page">{{ 'catalogo.nav.tipos' | translate }}</a>
      <a routerLink="/servicos-complementares" routerLinkActive="ativo" [routerLinkActiveOptions]="{ exact: true }"
        ariaCurrentWhenActive="page">{{ 'catalogo.nav.complementares' | translate }}</a>
    </nav>
  `,
  styles: [`
    nav { position: relative; box-sizing: border-box; width: fit-content; max-width: 100%; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px; padding: 4px; border: 1px solid #ffffff45; border-radius: 14px; background: #0d243d54; backdrop-filter: blur(12px); }
    nav::before { content: ''; position: absolute; inset: 4px auto 4px 4px; width: calc((100% - 12px) / 2); border-radius: 10px; background: #2d557e; box-shadow: inset 0 -2px 0 #60a5fa; pointer-events: none; }
    nav.complementares::before { transform: translateX(calc(100% + 4px)); }
    nav.entrada-animada::before { animation: ir-para-tipos 180ms ease both; }
    nav.complementares.entrada-animada::before { animation-name: ir-para-complementares; }
    a { z-index: 1; box-sizing: border-box; display: flex; align-items: center; justify-content: center; min-height: 44px; padding: 8px 18px; border-radius: 10px; color: #e9f3ff; text-align: center; text-decoration: none; font-size: .95rem; font-weight: 600; }
    a:not(.ativo):hover { background: #ffffff18; color: #fff; }
    a.ativo { color: #fff; font-weight: 700; }
    a:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
    @keyframes ir-para-tipos { from { transform: translateX(calc(100% + 4px)); } }
    @keyframes ir-para-complementares { from { transform: translateX(0); } }
    @media (prefers-reduced-motion: reduce) {
      nav.entrada-animada::before, nav.complementares.entrada-animada::before { animation: none; }
    }
  `],
})
export class CatalogoServicosNavComponent {
  private readonly rota = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly naRotaComplementares = this.rota.snapshot.routeConfig?.path === 'servicos-complementares';
  private readonly navegacao = this.router.getCurrentNavigation() ?? this.router.lastSuccessfulNavigation;
  private readonly rotaIrma = this.naRotaComplementares ? 'tipos-servico' : 'servicos-complementares';
  readonly mudouDeCatalogo = this.navegacao?.previousNavigation?.finalUrl?.root.children['primary']
    ?.segments.map(segmento => segmento.path).join('/') === this.rotaIrma;
}
