import '@angular/compiler';
import { describe, expect, it } from 'vitest';
import { buildChecklistPrintSection } from './os-print.util';

describe('Impressão do checklist da OS', () => {
  it('imprime as descrições completas em grupos e identifica estados sem depender de cor', () => {
    const descricao = 'REFERÊNCIA-'.repeat(80) + '\nVerificar <referência>';
    const html = buildChecklistPrintSection([
      { id: '1', categoria: 'BOLETIM', descricao, concluidoEm: '2026-12-07T14:00:00', concluidoPorNome: 'A & B' },
      { id: '2', categoria: 'DIRETRIZ', descricao: 'AD-2026-001' }
    ]);

    expect(html).toContain('1 de 2 itens concluídos');
    expect(html).toContain('Boletins de serviço');
    expect(html).toContain('Diretrizes de aeronavegabilidade');
    expect(html).toContain('REFERÊNCIA-'.repeat(80) + '\nVerificar &lt;referência&gt;');
    expect(html).toContain('☑ Concluído');
    expect(html).toContain('☐ Pendente');
    expect(html).toContain('A &amp; B');
  });

  it('omite a seção se a OS estiver sem checklist', () => {
    expect(buildChecklistPrintSection([])).toBe('');
    expect(buildChecklistPrintSection(null)).toBe('');
  });
});
