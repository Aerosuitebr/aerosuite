import { expect, test } from '@playwright/test';

test.use({ channel: process.env.PLAYWRIGHT_CHANNEL, video: 'off' });

test('mostra a próxima pendência da reconciliação e a atualiza ao salvar', async ({ page }) => {
  const menus = [{ id: 2, codigo: 'CONFORMIDADE_PAINEL', nome: 'Conformidade', rota: '/conformidade/contingencia', ativo: true }];
  const user = {
    id: 999, tenantId: 1, nome: 'Gestor', role: 'ADMIN',
    perfil: { id: 1, nome: 'Administrador', codigo: 'ADMIN' },
    funcionalidadeCodigos: ['CONFORMIDADE_PAINEL'], menuFuncionalidades: menus, modulosHabilitados: ['MRO', 'SGQ', 'conformidade']
  };
  await page.addInitScript(usuario => {
    const payload = btoa(JSON.stringify({ exp: 9999999999, sub: '999', tid: 1 }));
    localStorage.setItem('aerosuite_token', 'eyJhbGciOiJub25lIn0.' + payload + '.qa');
    localStorage.setItem('aerosuite_user', JSON.stringify(usuario));
    localStorage.setItem('aerosuite_tenant_codigo', 'default');
  }, user);
  let registro = {
    id: 1, titulo: 'Indisponibilidade de teste', status: 'EM_ANDAMENTO',
    periodoInicio: '2026-12-07', periodoFim: '2026-12-07',
    checklist: [{ id: '1', concluido: true }, { id: '2', concluido: false }, { id: '3', concluido: false }]
  };
  await page.route('**/api/**', async route => {
    const caminho = new URL(route.request().url()).pathname;
    let json: unknown = [];
    if (caminho.endsWith('/conformidade/contingencia/1') && route.request().method() === 'PUT') {
      registro = route.request().postDataJSON();
      expect(registro.checklist[1].concluido).toBe(true);
      json = registro;
    } else if (caminho.endsWith('/conformidade/contingencia')) json = { items: [registro], totalElements: 1 };
    else if (caminho.includes('/auth/me')) json = user;
    else if (caminho.includes('menu') || caminho.includes('funcionalidades')) json = menus;
    else if (caminho.includes('status')) json = { needsCompletion: false, canEdit: false };
    else if (caminho.includes('features')) json = { enabled: [] };
    await route.fulfill({ json });
  });

  await page.goto('/conformidade/contingencia');
  const linha = page.getByRole('row').filter({ hasText: 'Indisponibilidade de teste' });
  await expect(linha).toContainText('1/3 concluídos');
  await expect(linha).toContainText('07/12/2026');
  await expect(linha).toContainText('Inserir ou importar OS');
  await linha.getByRole('button', { name: 'Abrir checklist' }).click();
  const modal = page.getByRole('dialog').filter({ hasText: 'Checklist de reconciliação' });
  await expect(modal.getByRole('progressbar')).toHaveAttribute('value', '1');
  await expect(modal.locator('.resumo-conclusao')).toContainText('2 etapas pendentes');
  await modal.getByText('Inserir ou importar OS do período offline (Produção)', { exact: true }).last().click();
  await expect(modal.locator('.proxima-etapa')).toContainText('Anexar scans');
  await expect(modal.getByRole('progressbar')).toHaveAttribute('value', '2');
  await expect(modal.locator('.resumo-conclusao')).toContainText('1 etapa pendente');
  const anexar = modal.locator('.check-item label').filter({ hasText: 'Anexar scans' });
  await anexar.click();
  await expect(modal.locator('.resumo-conclusao')).toContainText('Todas as etapas marcadas');
  await anexar.click();
  await modal.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(linha).toContainText('2/3 concluídos');
  await expect(linha).toContainText('Anexar scans');
});
