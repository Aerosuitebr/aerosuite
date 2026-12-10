import { expect, test } from '@playwright/test';

test.use({ channel: process.env.PLAYWRIGHT_CHANNEL, video: 'off' });

const menu = [{ id: 1, codigo: 'TIPOS_SERVICO', nome: 'Tipos de serviço', rota: '/tipos-servico', ativo: true }];
const user = {
    id: 999, tenantId: 1, nome: 'Gestor', role: 'ADMIN',
    perfil: { id: 1, nome: 'Administrador', codigo: 'ADMIN' },
    funcionalidadeCodigos: ['TIPOS_SERVICO'], menuFuncionalidades: menu, modulosHabilitados: ['MRO']
};

test.beforeEach(async ({ page }) => {
  await page.addInitScript(usuario => {
    const payload = btoa(JSON.stringify({ exp: 9999999999, sub: '999', tid: 1 }));
    localStorage.setItem('aerosuite_token', `eyJhbGciOiJub25lIn0.${payload}.qa`);
    localStorage.setItem('aerosuite_user', JSON.stringify(usuario));
    localStorage.setItem('aerosuite_tenant_codigo', 'default');
  }, user);
});

test('edita itens compactos e salva o checklist pela barra fixa', async ({ page }) => {
  const enviados: unknown[] = [];
  await page.route('**/api/**', async route => {
    const caminho = new URL(route.request().url()).pathname;
    let json: unknown = [];
    let status = 200;
    if (caminho.endsWith('/tipos-servico')) {
      if (route.request().method() === 'POST') {
        const dados = route.request().postDataJSON();
        enviados.push(dados);
        status = 201;
        json = { id: 101, ...dados };
      } else {
        json = { items: [], totalElements: 0 };
      }
    } else if (caminho.endsWith('/tipos-servico/catalogo')) {
      json = { items: [], totalElements: 0, page: 0, size: 10, resumo: { todos: 0, comChecklist: 0, semChecklist: 0 } };
    } else if (caminho.endsWith('/fabricantes')) json = { items: [{ id: 1, nome: 'HONEYWELL' }] };
    else if (caminho.includes('/auth/me')) json = user;
    else if (caminho.includes('menu') || caminho.includes('funcionalidades')) json = menu;
    else if (caminho.includes('status')) json = { needsCompletion: false, canEdit: false };
    else if (caminho.includes('features')) json = { enabled: [] };
    await route.fulfill({ status, json });
  });

  await page.goto('/tipos-servico/new');
  await page.getByLabel('Nome do tipo de serviço').fill('Inspeção 1800 horas');
  await page.getByRole('radio', { name: /Com checklist/ }).press('Space');
  await page.getByLabel('Fabricante', { exact: true }).selectOption({ label: 'HONEYWELL' });
  const adicionar = page.getByRole('button', { name: 'Adicionar item ao checklist' });
  await adicionar.click();
  await page.getByRole('group', { name: 'Item 1' }).getByLabel('Categoria', { exact: true })
    .selectOption({ label: 'Boletins de serviço' });
  await page.getByRole('group', { name: 'Item 1' }).getByLabel('Descrição ou referência').fill('Referência do boletim');
  await page.getByRole('button', { name: 'Duplicar item' }).click();
  await expect(page.getByRole('group', { name: 'Item 2' }).getByLabel('Descrição ou referência')).toHaveValue('Referência do boletim');
  await page.getByRole('button', { name: 'Excluir item 2', exact: true }).click();
  await page.getByRole('button', { name: 'Confirmar exclusão' }).click();
  await expect(page.getByRole('button', { name: /Item 2 ·/ })).toHaveCount(0);
  await adicionar.click();
  const segundoItem = page.getByRole('group', { name: 'Item 2' });
  await expect(segundoItem.getByLabel('Descrição ou referência')).toBeFocused();
  await expect(page.getByRole('button', { name: /Item 1 ·/ })).toHaveAttribute('aria-expanded', 'false');
  await segundoItem.getByLabel('Categoria', { exact: true })
    .selectOption({ label: 'Diretrizes de aeronavegabilidade (ADs/DAs)' });
  await page.getByRole('button', { name: /Boletins 1/ }).click();
  await expect(page.getByRole('button', { name: /Item 2 ·/ })).toHaveCount(0);

  const salvar = page.getByRole('button', { name: 'Salvar tipo de serviço' });
  await expect(salvar).toBeInViewport();
  await salvar.click();
  await expect(page.getByRole('alert').filter({ hasText: 'Preencha a descrição do item 2.' })).toBeInViewport({ timeout: 4000 });
  await expect(segundoItem.getByLabel('Descrição ou referência')).toBeFocused();
  expect(enviados).toEqual([]);

  await segundoItem.getByLabel('Descrição ou referência').fill('Referência da diretriz');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(salvar).toBeInViewport();
  expect(await page.locator('.cadastro').evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
  await salvar.click();
  await expect(page).toHaveURL(/\/tipos-servico$/);
  expect(enviados).toEqual([{
    nome: 'INSPEÇÃO 1800 HORAS', descricao: '', fabricanteId: 1,
    checklistObrigatorio: [
      { categoria: 'BOLETIM', descricao: 'Referência do boletim' },
      { categoria: 'DIRETRIZ', descricao: 'Referência da diretriz' }
    ]
  }]);
});

test('inativa o tipo confirmado e remove da lista de ativos', async ({ page }) => {
  const tipo = { id: 16, nome: 'Inspeção para inativar', isActive: true };
  let ativo = true;
  await page.route('**/api/**', async route => {
    const requisicao = route.request();
    const caminho = new URL(requisicao.url()).pathname;
    let json: unknown = [];
    if (caminho.endsWith('/tipos-servico/16') && requisicao.method() === 'DELETE') {
      ativo = false;
      json = { ...tipo, isActive: false };
    } else if (caminho.endsWith('/tipos-servico/catalogo')) {
      json = {
        items: ativo ? [{ tipo, quantidadeOs: 0 }] : [], totalElements: Number(ativo), page: 0, size: 10,
        resumo: { todos: Number(ativo), comChecklist: 0, semChecklist: Number(ativo) },
      };
    } else if (caminho.includes('/auth/me')) json = user;
    else if (caminho.includes('menu') || caminho.includes('funcionalidades')) json = menu;
    else if (caminho.includes('status')) json = { needsCompletion: false, canEdit: false };
    else if (caminho.includes('features')) json = { enabled: [] };
    await route.fulfill({ json });
  });
  await page.goto('/tipos-servico');
  await page.getByRole('button', { name: 'Inativar Inspeção para inativar' }).click();
  const dialog = page.getByRole('alertdialog');
  await dialog.getByRole('button', { name: 'Inativar', exact: true }).click();
  await expect(page.getByText(tipo.nome, { exact: true })).toHaveCount(0);
  expect(ativo).toBe(false);
});

test('cadastra uma finalidade pelo formulário sem perder o serviço em edição', async ({ page }) => {
  const finalidades = [
    { id: 'DOCUMENTACAO', nome: 'Documentação' },
    { id: 'ARMAZENAMENTO', nome: 'Armazenamento' },
  ];
  await page.route('**/api/**', async route => {
    const pedido = route.request();
    const caminho = new URL(pedido.url()).pathname;
    let json: unknown = [];
    if (caminho.endsWith('/servicos-complementares/finalidades')) {
      if (pedido.method() === 'POST') {
        const finalidade = { id: 'personalizada', nome: pedido.postDataJSON().nome };
        finalidades.push(finalidade);
        json = finalidade;
      } else json = finalidades;
    } else if (caminho.includes('/auth/me')) json = user;
    else if (caminho.includes('menu') || caminho.includes('funcionalidades')) json = menu;
    else if (caminho.includes('status')) json = { needsCompletion: false, canEdit: false };
    else if (caminho.includes('features')) json = { enabled: [] };
    await route.fulfill({ json });
  });
  await page.goto('/servicos-complementares');
  await page.getByRole('button', { name: 'Novo serviço' }).click();
  const editor = page.getByRole('dialog', { name: 'Novo serviço' });
  const nome = editor.getByLabel('Nome do serviço');
  await nome.fill('Proteção do componente');
  const combo = editor.getByRole('combobox', { name: /Finalidade/ });
  await expect(combo.locator('option')).toContainText(['Sem finalidade definida', 'Documentação', 'Armazenamento']);
  await editor.getByRole('button', { name: 'Nova finalidade' }).click();
  const novaFinalidade = editor.getByLabel('Nome da finalidade');
  await expect(novaFinalidade).toBeFocused();
  await novaFinalidade.fill('Preservação especial');
  await novaFinalidade.press('Enter');
  await expect(combo).toHaveValue('personalizada');
  await expect(nome).toHaveValue('Proteção do componente');
  await expect(page).toHaveURL(/\/servicos-complementares$/);
});

test('mostra o nome e os indicadores ao editar com os itens recolhidos', async ({ page }) => {
  await page.route('**/api/**', async route => {
    const caminho = new URL(route.request().url()).pathname;
    let json: unknown = [];
    if (caminho.endsWith('/tipos-servico/20')) {
      json = {
        id: 20, nome: 'INSPEÇÃO 1800 HORAS', isActive: true, fabricanteId: 1,
        checklistObrigatorio: [
          { categoria: 'BOLETIM', descricao: 'XYZ123' },
          { categoria: 'BOLETIM', descricao: 'ABC456' },
          ...Array.from({ length: 40 }, (_, index) => ({ categoria: 'DIRETRIZ', descricao: 'AD-TESTE-' + index }))
        ]
      };
    } else if (caminho.endsWith('/fabricantes')) json = { items: [{ id: 1, nome: 'HONEYWELL' }] };
    else if (caminho.includes('/auth/me')) json = user;
    else if (caminho.includes('menu') || caminho.includes('funcionalidades')) json = menu;
    else if (caminho.includes('status')) json = { needsCompletion: false, canEdit: false };
    else if (caminho.includes('features')) json = { enabled: [] };
    await route.fulfill({ json });
  });
  await page.goto('/tipos-servico/edit/20');
  await expect(page.getByRole('heading', { name: 'INSPEÇÃO 1800 HORAS' })).toBeVisible();
  await expect(page.locator('.metricas')).toContainText('HONEYWELL');
  await expect(page.locator('.metricas')).toContainText('2 Boletins');
  await expect(page.getByText('Sem alterações pendentes', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /Item 1 · Boletins XYZ123/ })).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('complementary', { name: 'Resumo da configuração' })).toContainText('Configuração válida');
  await expect(page.getByText('42 de 42 configurados', { exact: true })).toBeVisible();
  await page.getByRole('searchbox', { name: 'Procurar item' }).fill('ABC456');
  await expect(page.getByRole('button', { name: /Item 1 ·/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Visualizar item 2', exact: true }).click();
  await expect(page.getByRole('group', { name: 'Item 2', exact: true })).toContainText('ABC456');
  await page.getByRole('button', { name: 'Editar item 2', exact: true }).click();
  await expect(page.getByRole('group', { name: 'Item 2', exact: true }).getByLabel('Descrição ou referência')).toBeFocused();
  await page.getByRole('button', { name: /Serviços de inspeção 0/ }).click();
  await expect(page.getByText('Nenhum item corresponde à busca e ao filtro.')).toBeVisible();
  await expect(page.getByText('42 de 42 configurados', { exact: true })).toBeVisible();
});
