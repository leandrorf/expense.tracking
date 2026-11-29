// Sair de verdade: o botao Sair revoga o refresh token e fecha a sessao do provedor (end_session).
// Usa uma conta propria, criada pela tela de cadastro do provedor: revogar o refresh token da conta demo
// derrubaria a sessao que o cy.login guarda em cache para as outras specs.
describe('Sair', () => {
  it('revoga o token e fecha a sessao do provedor: o proximo Entrar pede a senha de novo', () => {
    const identityUrl = Cypress.env('identityUrl') as string;
    const email = `logout-${Date.now()}@example.test`;

    cy.visit('/');
    cy.get('[data-cy=login]').click();
    cy.origin(identityUrl, { args: { email } }, ({ email }) => {
      cy.contains('a', 'Criar conta').click();
      cy.get('#displayName').type('Logout E2E');
      cy.get('#email').type(email);
      cy.get('#password').type('Correct-horse-1', { log: false });
      cy.get('button[type=submit]').click();
    });
    cy.get('[data-cy=session-active]', { timeout: 30_000 }).should('be.visible');

    cy.intercept('POST', `${identityUrl}/oauth/revoke`).as('revoke');
    cy.get('[data-cy=logout]').click();

    cy.wait('@revoke').its('response.statusCode').should('eq', 200);
    // O end_session volta para a SPA, sem tokens.
    cy.get('[data-cy=login]', { timeout: 20_000 }).should('be.visible');
    cy.window().then((win) => {
      expect(win.sessionStorage.getItem('expense.tokens')).to.equal(null);
    });

    // A sessao do provedor fechou: Entrar mostra a tela de login, em vez de voltar direto autenticado.
    cy.get('[data-cy=login]').click();
    cy.origin(identityUrl, () => {
      cy.get('#password').should('be.visible');
    });
  });
});
