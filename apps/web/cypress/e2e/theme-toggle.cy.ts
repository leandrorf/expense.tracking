/// <reference types="cypress" />

// MUI-12: o botao da barra alterna o tema claro/escuro e a escolha sobrevive a um recarregamento.
describe('Tema claro e escuro', () => {
  const background = () => cy.get('body').then(($body) => getComputedStyle($body[0]).backgroundColor);

  beforeEach(() => {
    cy.login(Cypress.env('demoEmail'), Cypress.env('demoPassword'));
    cy.visit('/');
    cy.get('[data-cy=session-active]').should('be.visible');
  });

  afterEach(() => {
    // Volta a seguir o sistema, para nao afetar os outros specs.
    cy.window().then((win) => win.localStorage.removeItem('expense.colorMode'));
  });

  it('alterna o tema pelo botao da barra e lembra a escolha', () => {
    cy.get('[data-cy=theme-toggle]')
      .invoke('attr', 'data-mode')
      .then((initial) => {
        const other = initial === 'dark' ? 'light' : 'dark';
        background().then((before) => {
          cy.get('[data-cy=theme-toggle]').click();
          cy.get('[data-cy=theme-toggle]').should('have.attr', 'data-mode', other);
          background().should('not.eq', before);
          cy.window().its('localStorage').invoke('getItem', 'expense.colorMode').should('eq', other);

          cy.reload();
          cy.get('[data-cy=session-active]').should('be.visible');
          cy.get('[data-cy=theme-toggle]').should('have.attr', 'data-mode', other);

          cy.get('[data-cy=theme-toggle]').click();
          cy.get('[data-cy=theme-toggle]').should('have.attr', 'data-mode', initial);
          background().should('eq', before);
        });
      });
  });
});
