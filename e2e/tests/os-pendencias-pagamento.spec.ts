import { expect, test } from '@playwright/test';

test.use({ channel: process.env.PLAYWRIGHT_CHANNEL, video: 'off' });

test('mostra totais, busca, filtra pagamentos e mantém a ação legível no celular', async ({ page }) => {
  const menu = [{ id: 1, codigo: 'ORDEM_SERVICO', nome: 'Ordens de serviço', rota: '/os', ativo: true }];
  const user = {
    id: 999, tenantId: 1, nome: 'Gestor', role: 'ADMIN',
    perfil: { id: 1, nome: 'Administrador', codigo: 'ADMIN' },
    funcionalidadeCodigos: ['ORDEM_SERVICO'], menuFuncionalidades: menu, modulosHabilitados: ['MRO', 'os']
  };
  await page.addInitScript(usuario => {
    const payload = btoa(JSON.stringify({ exp: 9999999999, sub: '999', tid: 1 }));
    localStorage.setItem('aerosuite_token', `eyJhbGciOiJub25lIn0.${payload}.qa`);
    localStorage.setItem('aerosuite_user', JSON.stringify(usuario));
    localStorage.setItem('aerosuite_tenant_codigo', 'default');
  }, user);
  let consultas = 0;
  await page.route('**/api/**', async route => {
    const url = new URL(route.request().url());
    let json: unknown = [];
    if (url.pathname.endsWith('/pendentes-pagamento-trocas')) {
      expect(url.searchParams.get('incluirConfirmados')).toBe('true');
      consultas++;
      json = [
        { id: 70, idOs: 1212, clienteNome: 'Oficina São João', numOsOriginal: 'TE-88',
          itensPendentesPagamento: 2, itensConfirmados: 1, itensPendentesSemValor: 1, valorPendente: 450, diasPendencia: 7 },
        { id: 71, idOs: 1213, clienteNome: 'Oficina Azul',
          itensPendentesPagamento: 0, itensConfirmados: 1, itensPendentesSemValor: 0, valorPendente: null },
        ...(consultas > 1 ? [{
          id: 150, idOs: 1500, clienteNome: 'Pendência recente',
          itensPendentesPagamento: 1, itensConfirmados: 0, itensPendentesSemValor: 0, valorPendente: 700, diasPendencia: 0
        }] : []),
        ...Array.from({ length: consultas > 1 ? 11 : 0 }, (_, index) => ({
          id: 100 + index, idOs: 1300 + index, clienteNome: 'Oficina confirmada',
          itensPendentesPagamento: 0, itensConfirmados: 1, itensPendentesSemValor: 0, valorPendente: null
        }))
      ];
    } else if (url.pathname.includes('/auth/me')) json = user;
    else if (url.pathname.includes('menu') || url.pathname.includes('funcionalidades')) json = menu;
    else if (url.pathname.includes('status')) json = { needsCompletion: false, canEdit: false };
    else if (url.pathname.includes('features')) json = { enabled: [] };
    await route.fulfill({ json });
  });

  await page.goto('/os/pendentes-pagamento-trocas');
  const resumo = page.locator('.metricas');
  await expect(resumo).toContainText(/R\$\s*450,00/);
  await expect(resumo).toContainText('1 item sem valor informado');
  await expect(page.getByText('Oficina Azul')).toHaveCount(0);
  await expect(page.getByText('1 cliente com pendência')).toBeVisible();
  await expect(page.getByText('Exibindo 1 de 1 resultado')).toBeVisible();
  await expect(page.getByText(/Atualizado às/)).toBeVisible();
  const cardPendente = page.getByRole('link', { name: 'Abrir OS 1212' });
  await cardPendente.hover();
  await expect(cardPendente).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, -2)');
  await page.getByRole('button', { name: 'Confirmadas' }).click();
  await expect(page.getByText('Oficina Azul')).toBeVisible();
  await page.getByRole('button', { name: 'Todas' }).click();
  await page.getByRole('searchbox').fill('te-88');
  await expect(page.getByText('Oficina São João')).toBeVisible();
  await expect(page.getByText('Oficina Azul')).toHaveCount(0);
  await page.getByRole('searchbox').fill('sem resultado');
  await expect(page.getByRole('heading', { name: 'Nenhuma OS encontrada' })).toBeVisible();
  await page.getByRole('button', { name: 'Limpar busca' }).click();

  await page.setViewportSize({ width: 390, height: 844 });
  const detalhes = cardPendente;
  await expect(detalhes).toBeVisible();
  await expect(detalhes).toHaveAttribute('href', '/os?editId=70');
  await expect(detalhes).toContainText('Oficina São João');
  await expect(detalhes.locator('.prazo.critica')).toHaveText('Há 7 dias');
  expect(await page.locator('.pagamentos').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await page.getByRole('button', { name: 'Atualizar', exact: true }).click();
  await expect(page.getByText('Exibindo 1–12 de 14 resultados')).toBeVisible();
  const cards = page.locator('.ordem');
  await expect(cards.first()).toHaveAccessibleName('Abrir OS 1212');
  await page.getByLabel('Ordenar por').selectOption('maior-valor');
  await expect(cards.first()).toHaveAccessibleName('Abrir OS 1500');
  await page.getByRole('button', { name: 'Próxima', exact: true }).click();
  await expect(page.getByText('Exibindo 13–14 de 14 resultados')).toBeVisible();
});
