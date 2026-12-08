import { expect, test } from '@playwright/test';

test.use({ channel: process.env.PLAYWRIGHT_CHANNEL, video: 'off' });

test('atualiza o progresso por categoria e imprime os itens completos da OS', async ({ page }) => {
  const menu = [{ id: 2, codigo: 'ORDEM_SERVICO', nome: 'Ordens de serviço', rota: '/os', ativo: true }];
  const user = {
    id: 999, tenantId: 1, nome: 'Mecânico de teste', role: 'ADMIN',
    perfil: { id: 1, nome: 'Administrador', codigo: 'ADMIN' },
    funcionalidadeCodigos: ['ORDEM_SERVICO'], menuFuncionalidades: menu, modulosHabilitados: ['MRO', 'os']
  };
  const longo = 'REFERENCIA-'.repeat(14);
  const itens = [
    { id: 'a', categoria: 'BOLETIM', descricao: 'SB-12345 - Inspeção do compressor', concluidoEm: '2026-12-07T14:00:00' },
    { id: 'b', categoria: 'BOLETIM', descricao: longo, concluidoEm: null },
    { id: 'c', categoria: 'DIRETRIZ', descricao: 'AD-2026-001', concluidoEm: null }
  ];
  const os = {
    id: 55, idOs: 55, clienteNome: 'Oficina de teste', dtAbertura: '2026-12-07',
    mecanicoResponsavelId: 999, statusExecucao: 'EM_ANDAMENTO', checklistInspecao: itens
  };
  await page.addInitScript(usuario => {
    const payload = btoa(JSON.stringify({ exp: 9999999999, sub: '999', tid: 1 }));
    localStorage.setItem('aerosuite_token', `eyJhbGciOiJub25lIn0.${payload}.qa`);
    localStorage.setItem('aerosuite_user', JSON.stringify(usuario));
    localStorage.setItem('aerosuite_tenant_codigo', 'default');
  }, user);
  await page.route('**/api/**', async route => {
    const caminho = new URL(route.request().url()).pathname;
    let json: unknown = [];
    if (caminho.endsWith('/os/55/checklist-inspecao')) {
      expect(route.request().postDataJSON()).toMatchObject({ itemId: 'c', concluido: true });
      itens[2].concluidoEm = '2026-12-07T14:30:00';
      json = os;
    } else if (caminho.endsWith('/os/55')) json = os;
    else if (caminho.endsWith('/os')) json = { items: [os], totalElements: 1, size: 10, page: 0 };
    else if (caminho.includes('/auth/me')) json = user;
    else if (caminho.includes('menu') || caminho.includes('funcionalidades')) json = menu;
    else if (caminho.includes('status')) json = { needsCompletion: false, canEdit: false };
    else if (caminho.includes('features')) json = { enabled: [] };
    else if (caminho.includes('fabricantes') || caminho.includes('tipos-servico') || caminho.endsWith('/fcu')) json = { items: [] };
    await route.fulfill({ json });
  });

  await page.goto('/os');
  await page.locator('.os-record-link').first().click();
  const checklist = page.getByRole('region', { name: 'Checklist de execução' });
  await expect(checklist.getByText('1 de 3 itens concluídos')).toBeVisible();
  await expect(checklist.getByText('33%')).toBeVisible();
  await expect(checklist.getByText('SB-12345', { exact: true })).toBeVisible();
  await expect(checklist.getByText('Inspeção do compressor', { exact: true })).toBeVisible();

  const busca = checklist.getByRole('searchbox', { name: 'Buscar no checklist' });
  await busca.fill('inspecao do compressor');
  await expect(checklist.getByText('1 de 3 itens na visualização')).toBeVisible();
  await expect(checklist.getByText('SB-12345', { exact: true })).toBeVisible();
  await busca.fill('');
  await checklist.getByRole('button', { name: /^Pendentes/ }).click();
  await expect(checklist.getByText('SB-12345', { exact: true })).toHaveCount(0);
  await expect(checklist.getByText('1 de 3 itens concluídos')).toBeVisible();
  await checklist.getByRole('button', { name: /^Todos/ }).click();
  const categoria = checklist.getByRole('combobox', { name: 'Categoria do checklist' });
  await categoria.selectOption('DIRETRIZ');
  await expect(checklist.getByRole('checkbox', { name: 'AD-2026-001' })).toBeVisible();
  await expect(checklist.getByText('SB-12345', { exact: true })).toHaveCount(0);
  await categoria.selectOption('todas');

  const texto = checklist.getByText(longo, { exact: true }).first();
  await expect(texto).toHaveAttribute('title', longo);
  expect(await texto.evaluate(element => element.scrollWidth > element.clientWidth)).toBe(true);
  const detalhes = checklist.locator('li').filter({ hasText: longo }).locator('details');
  await detalhes.locator('summary').click();
  await expect(detalhes.locator('p')).toBeVisible();

  const diretrizes = checklist.locator('.grupo').filter({ hasText: 'Diretrizes de aeronavegabilidade' });
  await expect(diretrizes.locator('summary')).toContainText('1 item');
  await expect(diretrizes).not.toHaveAttribute('open', '');
  const progressoDiretrizes = diretrizes.getByRole('progressbar', { name: 'Progresso de Diretrizes de aeronavegabilidade' });
  await expect(progressoDiretrizes).toBeVisible();
  await expect(progressoDiretrizes).toHaveAttribute('data-faixa', 'inicial');
  await expect(diretrizes.locator('summary')).toContainText('0/1 concluídos');
  await diretrizes.locator('summary').click();
  await diretrizes.getByRole('checkbox', { name: 'AD-2026-001' }).click();
  await expect(checklist.getByText('2 de 3 itens concluídos')).toBeVisible();
  await expect(progressoDiretrizes).toHaveAttribute('data-faixa', 'completo');
  await expect(diretrizes.locator('summary')).toContainText('1/1 concluídos');
  await expect(diretrizes.getByRole('checkbox', { name: 'AD-2026-001' })).toBeChecked();

  await page.keyboard.press('Escape');
  await expect(checklist).not.toBeVisible();
  await page.locator('.os-record-link').first().click();
  await expect(checklist.getByText('2 de 3 itens concluídos')).toBeVisible();
  await expect(checklist.getByRole('checkbox', { name: 'SB-12345 - Inspeção do compressor' })).toBeChecked();
  await diretrizes.locator('summary').click();
  await expect(diretrizes.getByRole('checkbox', { name: 'AD-2026-001' })).toBeChecked();

  await page.keyboard.press('Escape');
  await expect(checklist).not.toBeVisible();
  await page.getByRole('button', { name: /Mais ações/ }).first().click();
  const popup = page.waitForEvent('popup');
  await page.getByRole('menuitem', { name: /Imprimir/ }).click();
  const impressao = await popup;
  await impressao.emulateMedia({ media: 'print' });
  const impresso = impressao.getByRole('region', { name: 'Checklist obrigatório' });
  await expect(impresso.getByText('2 de 3 itens concluídos')).toBeVisible();
  await expect(impresso.getByText(longo, { exact: true })).toBeVisible();
  await expect(impresso.getByText('☐ Pendente', { exact: true })).toBeVisible();
  await expect(impresso.getByText('☑ Concluído', { exact: true })).toHaveCount(2);
});
