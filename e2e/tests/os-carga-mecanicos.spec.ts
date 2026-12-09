import { expect, test } from '@playwright/test';

test.use({ channel: process.env.PLAYWRIGHT_CHANNEL, video: 'off' });

test('prioriza a equipe pela carga atual e abre as OS da métrica', async ({ page }) => {
  const menu = [{ id: 2, codigo: 'ORDEM_SERVICO', nome: 'Ordens de serviço', rota: '/os', ativo: true }];
  const user = {
    id: 999, tenantId: 1, nome: 'Gestor', role: 'ADMIN',
    perfil: { id: 1, nome: 'Administrador', codigo: 'ADMIN' },
    funcionalidadeCodigos: ['ORDEM_SERVICO'], menuFuncionalidades: menu, modulosHabilitados: ['MRO', 'os']
  };
  await page.addInitScript(usuario => {
    const payload = btoa(JSON.stringify({ exp: 9999999999, sub: '999', tid: 1 }));
    localStorage.setItem('aerosuite_token', 'eyJhbGciOiJub25lIn0.' + payload + '.qa');
    localStorage.setItem('aerosuite_user', JSON.stringify(usuario));
    localStorage.setItem('aerosuite_tenant_codigo', 'default');
  }, user);
  const mecanicos = [
    { mecanicoId: 1, mecanicoNome: 'João', cargaAtual: 15 },
    { mecanicoId: 2, mecanicoNome: 'Élcio', cargaAtual: 0 },
    { mecanicoId: 3, mecanicoNome: 'Pedro', cargaAtual: 5 },
    { mecanicoId: 4, mecanicoNome: 'Carlos', cargaAtual: 10 },
    { mecanicoId: 5, mecanicoNome: 'Ana', cargaAtual: 1 },
    { mecanicoId: 6, mecanicoNome: 'Beatriz', cargaAtual: 2 },
    { mecanicoId: 7, mecanicoNome: 'Davi', cargaAtual: 3 },
    { mecanicoId: 8, mecanicoNome: 'Lúcia', cargaAtual: 4 }
  ].map(mecanico => ({
    ...mecanico, atribuidasPeriodo: mecanico.cargaAtual,
    emAndamentoPeriodo: mecanico.cargaAtual, concluidasPeriodo: mecanico.mecanicoId <= 4 ? 3 : 0
  }));
  let fila = { totalSemAtribuicao: 175, totalAlertaSemAtribuicao5Dias: 175 };
  await page.route('**/api/**', async route => {
    const url = new URL(route.request().url());
    const caminho = url.pathname;
    let json: unknown = [];
    if (caminho.endsWith('/carga-mecanicos')) {
      const periodo = url.searchParams.get('periodo');
      json = {
        periodo, dataInicio: '2026-12-07', dataFim: '2026-12-07',
        ...fila, totalEmAndamento: 40, mecanicos
      };
    } else if (caminho.endsWith('/carga-mecanicos/os')) {
      const tipo = url.searchParams.get('tipo');
      if (tipo === 'EM_ANDAMENTO') {
        json = [{ id: 56, clienteNome: 'Oficina em andamento', dtAbertura: '2026-12-07' }];
      } else {
        expect(tipo).toBe('CONCLUIDAS');
        expect(url.searchParams.get('periodo')).toBe('SEMANA');
      }
    } else if (caminho.endsWith('/carga-mecanicos/1/os')) {
      expect(url.searchParams.get('tipo')).toBe('CARGA_ATUAL');
      json = [{ id: 55, clienteNome: 'Oficina de teste', dtAbertura: '2026-12-07' }];
    } else if (caminho.endsWith('/alerta-sem-atribuicao/os')) {
      json = Array.from({ length: 175 }, (_, indice) => ({
        id: 1000 + indice, clienteNome: 'Oficina da fila', dtAbertura: '2026-11-01'
      }));
    } else if (caminho.includes('/auth/me')) json = user;
    else if (caminho.includes('menu') || caminho.includes('funcionalidades')) json = menu;
    else if (caminho.includes('status')) json = { needsCompletion: false, canEdit: false };
    else if (caminho.includes('features')) json = { enabled: [] };
    await route.fulfill({ json });
  });

  await page.goto('/os/carga-mecanicos');
  await expect(page.locator('.mech-card h3')).toHaveText(['Élcio', 'Ana', 'Beatriz', 'Davi', 'Lúcia', 'Pedro', 'Carlos', 'João']);
  await expect(page.getByRole('button', { name: /175 OS atrasadas/ })).toBeVisible();
  await page.getByRole('button', { name: /175 OS atrasadas/ }).click();
  const modalFila = page.getByRole('dialog');
  const filtroFila = modalFila.getByRole('searchbox', { name: 'Filtrar ordens de serviço' });
  await expect(modalFila.locator('.os-card')).toHaveCount(175);
  await modalFila.locator('.os-card').first().hover();
  const caixaModal = await modalFila.boundingBox();
  const caixaCampo = await filtroFila.boundingBox();
  const controleFonte = modalFila.getByRole('group', { name: 'Tamanho da fonte dos resultados' });
  const aumentar = controleFonte.getByRole('button', { name: 'Aumentar fonte dos resultados' });
  const diminuir = controleFonte.getByRole('button', { name: 'Diminuir fonte dos resultados' });
  const caixaFonte = await controleFonte.boundingBox();
  await controleFonte.locator('.lfs-caption').hover();
  await controleFonte.locator('.lfs-value').hover();
  await aumentar.hover();
  await expect(page.getByRole('tooltip').filter({ hasText: 'Aumentar fonte' })).toHaveCount(0);
  await aumentar.click();
  await expect(controleFonte).toContainText('113%');
  await diminuir.hover();
  await expect(page.getByRole('tooltip').filter({ hasText: 'Diminuir fonte' })).toHaveCount(0);
  expect(await controleFonte.boundingBox()).toEqual(caixaFonte);
  expect(await modalFila.boundingBox()).toEqual(caixaModal);
  await diminuir.click();
  await expect(controleFonte).toContainText('100%');
  await filtroFila.hover();
  await filtroFila.fill('sem resultado');
  await expect(modalFila.getByText('Nenhuma OS corresponde ao filtro.')).toBeVisible();
  expect(await modalFila.boundingBox()).toEqual(caixaModal);
  expect(await filtroFila.boundingBox()).toEqual(caixaCampo);
  await page.keyboard.press('Escape');
  await expect(modalFila).toHaveCount(0);
  await expect(page.getByRole('button', { name: /40 Em andamento/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /12 Concluídas hoje/ })).toBeVisible();
  const status = page.getByRole('region', { name: 'Status operacional' });
  await expect(status).toHaveAttribute('data-estado', 'critico');
  await expect(status).toContainText('Fila com atrasos');
  await expect(status).toContainText('Há OS em andamento.');
  await expect(status).toContainText('175 OS aguardam distribuição.');
  await expect(page.locator('.equilibrio')).toContainText('5,0 OS por mecânico em média');
  await expect(page.locator('.legenda-carga [data-carga="critica"]')).toContainText('1 Sobrecarregado');
  await expect(page.locator('.legenda-carga [data-carga="livre"]')).toContainText('1 Livre');
  const fundos = await page.locator('.mech-card').evaluateAll(cards =>
    cards.map(card => getComputedStyle(card).backgroundColor));
  expect(new Set(fundos).size).toBe(5);
  const kpiExecucao = page.getByRole('button', { name: /Em andamento \(geral\)/ });
  await kpiExecucao.hover();
  await expect(kpiExecucao).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, -2)');
  const primeiroCard = page.locator('.mech-card').first();
  const metrica = primeiroCard.getByRole('button', { name: /^Livre.*Carga atual/i });
  await metrica.hover();
  await expect(primeiroCard).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, -2)');
  await expect(metrica).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, -2)');
  await expect(page.locator('.diagnostico')).toHaveText('1 mecânico com 13 ou mais OS abertas');
  await page.getByRole('button', { name: /Mecânicos sem OS abertas/ }).click();
  await expect(page.locator('.mech-card h3')).toHaveText(['Élcio']);
  await page.getByRole('button', { name: 'Limpar filtro de mecânicos livres' }).click();
  await page.getByRole('button', { name: /Em andamento \(geral\)/ }).click();
  await expect(page.getByRole('dialog').getByText('Oficina em andamento')).toBeVisible();
  await page.getByRole('button', { name: 'Fechar', exact: true }).click();
  await expect(page.locator('.mech-card').first()).toContainText('Livre');
  const busca = page.getByRole('searchbox', { name: 'Buscar mecânico' });
  await busca.fill('elcio');
  await expect(page.locator('.mech-card h3')).toHaveText(['Élcio']);
  await busca.fill('');
  await page.getByRole('radio', { name: 'Semanal' }).click();
  await expect(page.getByText('Concluídas na semana', { exact: true })).toHaveCount(8);
  await page.getByRole('button', { name: /Concluídas na semana pela equipe/ }).click();
  await expect(page.getByRole('dialog').getByText('Nenhuma OS neste recorte.')).toBeVisible();
  await page.getByRole('button', { name: 'Fechar', exact: true }).click();
  const abrirJoao = page.getByRole('button', { name: 'Ver carga atual de João' });
  await abrirJoao.focus();
  const linhaJoao = page.locator('.mech-card').filter({ has: abrirJoao });
  expect(await linhaJoao.evaluate(linha => getComputedStyle(linha, '::before').opacity)).toBe('1');
  await abrirJoao.press('Enter');
  await expect(page.getByRole('dialog').getByText('Oficina de teste')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.locator('.mech-card').filter({ hasText: 'Élcio' }).getByRole('button', { name: /^Livre.*Carga atual/i }).click();
  await expect(page.getByRole('dialog').getByText('Nenhuma OS neste recorte.')).toBeVisible();
  fila = { totalSemAtribuicao: 4, totalAlertaSemAtribuicao5Dias: 0 };
  await page.reload();
  await expect(status).toHaveAttribute('data-estado', 'atencao');
  await expect(status).toContainText('Fila aguardando distribuição');
  fila = { totalSemAtribuicao: 0, totalAlertaSemAtribuicao5Dias: 0 };
  await page.reload();
  await expect(status).toHaveAttribute('data-estado', 'regular');
  await expect(status).toContainText('Sem fila de distribuição');
});
