import { Component, DestroyRef, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, catchError, exhaustMap, filter, timeout, timer } from 'rxjs';
import { deployedFrontendSha } from './deployed-frontend-sha';

interface DeploymentStatus {
  target: string;
  state: 'running' | 'complete' | 'failed' | 'idle';
  progress: number;
  stage: string;
}

@Component({
  selector: 'app-deployment-notification',
  standalone: true,
  template: `
    @if (permission() === 'default') {
      <button type="button" (click)="enable()">Ativar avisos de atualização no Windows</button>
    }
  `,
  styles: ['button { font: inherit; color: inherit; background: transparent; border: 1px solid currentColor; border-radius: .35rem; padding: .25rem .5rem; cursor: pointer; }']
})
export class DeploymentNotificationComponent {
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  readonly permission = signal<NotificationPermission>(
    deployedFrontendSha && typeof Notification !== 'undefined' && window.isSecureContext
      ? Notification.permission : 'denied'
  );
  private lastNotice = '';

  constructor() {
    timer(0, 8_000).pipe(
      filter(() => this.permission() === 'granted'),
      exhaustMap(() => this.http.get<DeploymentStatus>('/deployment-status.json').pipe(
        timeout(6_000),
        catchError(() => EMPTY)
      )),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(status => this.notify(status));
  }

  async enable() {
    try {
      this.permission.set(await Notification.requestPermission());
    } catch {
      this.permission.set('denied');
    }
  }

  private notify(status: DeploymentStatus) {
    if (!status.target || status.state === 'idle' || status.target === deployedFrontendSha) return;
    const key = [status.target, status.state, status.progress].join(':');
    if (key === this.lastNotice) return;
    try {
      if (localStorage.getItem('aerosuite-deployment-notice') === key) return;
    } catch { /* Storage can be disabled. */ }

    const running = status.state === 'running';
    const title = running ? `AeroSuite atualizando · ${status.progress}%`
      : status.state === 'complete' ? 'Atualização do AeroSuite concluída' : 'Atualização do AeroSuite não concluída';
    const body = running
      ? `${status.stage}. Salve e finalize o que estiver fazendo. Quando a atualização terminar, use Ctrl+F5 para recarregar e continuar.`
      : status.state === 'complete'
        ? 'Salve o que estiver fazendo e pressione Ctrl+F5 na aba do AeroSuite para continuar na nova versão.'
        : 'Mantenha sua aba aberta e aguarde a confirmação de uma nova atualização antes de recarregar.';
    try {
      const notice = new Notification(title, { body, tag: 'aerosuite-deployment', icon: '/favicon-48.png' });
      notice.onclick = () => { window.focus(); notice.close(); };
      this.lastNotice = key;
      localStorage.setItem('aerosuite-deployment-notice', key);
    } catch { /* Notification or storage can be blocked by browser policy. */ }
  }
}
