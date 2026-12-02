// MFA-7 (ADR-0022): o link "Seguranca" abre a tela de seguranca da conta no provedor (lrf.auth.api), onde a pessoa liga a
// verificacao em duas etapas. O demo e compartilhado pelas specs: a tela so e conferida, o segundo fator nao e ligado.
describe('Seguranca da conta', () => {
  beforeEach(() => {
    cy.login(Cypress.env('demoEmail'), Cypress.env('demoPassword'));
    cy.visit('/');
    cy.get('[data-cy=session-active]').should('be.visible');
  });

  it('leva a tela de seguranca do provedor, com a verificacao em duas etapas desligada', () => {
    const identityUrl = Cypress.env('identityUrl') as string;
    cy.get('[data-cy=account-security]')
      .should('have.attr', 'href', `${identityUrl}/account/security`)
      .and('have.attr', 'target', '_blank');

    // A sessao do provedor (aberta no login) vale para a tela.
    cy.origin(identityUrl, () => {
      cy.visit('/account/security');
      cy.get('#mfa-status').should('have.attr', 'data-enabled', 'false');
      cy.get('#mfa-start').should('be.visible');
    });
  });
});
