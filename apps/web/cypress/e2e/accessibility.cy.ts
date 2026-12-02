/// <reference types="cypress" />
import type { Result } from 'axe-core';

// MUI-13: checagem axe nas abas principais, nos dois temas. Falha em violacao "serious" ou "critical";
// as menores ("minor", "moderate") ficam de fora para nao travar a suite por detalhe.
const TABS = ['summary', 'forecast', 'transactions', 'recurrences', 'import', 'categories', 'budgets', 'goals', 'accounts', 'cards', 'accounting', 'tax'];

/** Lista cada violacao no terminal (regra, impacto e os elementos), para o CI mostrar o motivo. */
function report(where: string) {
  return (violations: Result[]) => {
    const lines = violations.flatMap((v) => [
      `[a11y] ${where}: ${v.id} (${v.impact}) - ${v.help}`,
      // O html e o resumo (no contraste: as cores e a razao medida) dizem qual e o elemento; a classe do
      // Emotion sozinha nao diz.
      ...v.nodes.slice(0, 5).flatMap((n) => [
        `    ${n.target.join(' ')}`,
        `      ${n.html.slice(0, 300)}`,
        `      ${(n.failureSummary ?? '').replace(/\s+/g, ' ').slice(0, 300)}`,
      ]),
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
      // Sem transicoes nem animacoes: o axe mede a cor final. Com elas, um botao que acabou de sair do
      // "desabilitado" (fim do carregamento) ainda esta no meio da troca de cor e o contraste sai errado.
      cy.document().then((doc) => {
        const style = doc.createElement('style');
        style.textContent = '*, *::before, *::after { transition: none !important; animation: none !important; }';
        doc.head.appendChild(style);
      });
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
