/// <reference types="cypress" />
import type { Result } from 'axe-core';

// MUI-13: checagem axe nas abas principais, nos dois temas. Falha em violacao "serious" ou "critical";
// as menores ("minor", "moderate") ficam de fora para nao travar a suite por detalhe.
const TABS = ['summary', 'forecast', 'transactions', 'recurrences', 'import', 'budgets', 'goals', 'accounts', 'cards', 'accounting'];

/** Lista cada violacao no terminal (regra, impacto e os elementos), para o CI mostrar o motivo. */
function report(where: string) {
  return (violations: Result[]) => {
    const lines = violations.flatMap((v) => [
      `[a11y] ${where}: ${v.id} (${v.impact}) - ${v.help}`,
      ...v.nodes.slice(0, 5).map((n) => `    ${n.target.join(' ')}`),
    ]);
    cy.task('log', lines.join('\n'));
  };
}

describe('Acessibilidade (axe)', () => {
  beforeEach(() => {
    cy.login(Cypress.env('demoEmail'), Cypress.env('demoPassword'));
  });

  (['dark', 'light'] as const).forEach((mode) => {
    it(`as abas principais nao tem violacao grave no tema ${mode === 'dark' ? 'escuro' : 'claro'}`, () => {
      cy.visit('/', { onBeforeLoad: (win) => win.localStorage.setItem('expense.colorMode', mode) });
      cy.get('[data-cy=theme-toggle]').should('have.attr', 'data-mode', mode);
      cy.injectAxe();

      TABS.forEach((tab) => {
        cy.get(`[data-cy=tab-${tab}]`).click();
        // Espera a tela sair do "Carregando…" antes de verificar.
        cy.contains('Carregando…').should('not.exist');
        // `--env a11yReportOnly=true` so lista as violacoes sem falhar (para levantar tudo de uma vez).
        cy.checkA11y(
          undefined,
          { includedImpacts: ['serious', 'critical'] },
          report(`${mode}/${tab}`),
          Cypress.env('a11yReportOnly') === true,
        );
      });

      cy.window().then((win) => win.localStorage.removeItem('expense.colorMode'));
    });
  });
});
