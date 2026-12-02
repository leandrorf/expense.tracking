import { appToday } from '../support/appDate';

// CTG (ADR-0021): juntar duas categorias. "Velha" (dois lancamentos e um orcamento) vira "Nova" (que ja existe): a previa
// diz o que muda, os lancamentos passam para "Nova" (o historico diz "ao renomear a categoria") e o orcamento tambem.
describe('Renomear ou juntar categorias', () => {
  const pad = (n: number) => String(n).padStart(2, '0');
  const today = appToday();
  const iso = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;

  beforeEach(() => {
    cy.login(Cypress.env('demoEmail'), Cypress.env('demoPassword'));
    cy.visit('/');
    cy.get('[data-cy=session-active]').should('be.visible');
  });

  it('junta a categoria antiga na nova, com lancamentos, historico e orcamento', () => {
    const stamp = Date.now();
    const account = `E2E Renomear ${stamp}`;
    const [oldCategory, newCategory] = [`Velha ${stamp}`, `Nova ${stamp}`];

    cy.get('[data-cy=tab-accounts]').click();
    cy.get('[data-cy=account-name]').type(account);
    cy.get('[data-cy=account-submit]').click();
    cy.get('[data-cy=accounts-table]').contains('td', account).should('be.visible');

    cy.get('[data-cy=tab-transactions]').click();
    for (const [description, category] of [[`A ${stamp}`, oldCategory], [`B ${stamp}`, oldCategory], [`C ${stamp}`, newCategory]]) {
      cy.get('[data-cy=tx-account]').select(account);
      cy.get('[data-cy=tx-payment-method]').select('Pix');
      cy.get('[data-cy=tx-description]').type(description);
      cy.get('[data-cy=tx-category]').clear().type(category);
      cy.get('[data-cy=tx-amount]').type('10');
      cy.get('[data-cy=tx-date]').clear().type(iso);
      cy.get('[data-cy=tx-submit]').click();
      cy.contains('[data-cy=tx-row]', description).should('exist');
    }

    cy.get('[data-cy=tab-budgets]').click();
    cy.get('[data-cy=budget-category]').type(oldCategory);
    cy.get('[data-cy=budget-scope]').select('Personal');
    cy.get('[data-cy=budget-amount]').type('100');
    cy.get('[data-cy=budget-submit]').click();
    cy.get(`[data-cy=budgets-personal] [data-cy=budget-row][data-category="${oldCategory}"]`).should('exist');

    // A lista vem da projecao: reabre a aba ate a categoria aparecer.
    const waitForCategory = (attempts = 20) => {
      cy.get('[data-cy=tab-categories]').click();
      cy.get('[data-cy=cat-in-use]').then(($table) => {
        const cells = $table.find(`[data-cy=cat-in-use-row][data-category="${oldCategory}"] td`);
        if (cells.eq(1).text().trim() === '2') return;
        if (attempts <= 1) throw new Error(`"${oldCategory}" nao apareceu com os dois lancamentos.`);
        cy.get('[data-cy=tab-transactions]').click();
        cy.wait(1_500);
        waitForCategory(attempts - 1);
      });
    };
    waitForCategory();

    cy.get(`[data-cy=cat-in-use-row][data-category="${oldCategory}"]`).find('[data-cy=cat-rename-open]').click();
    cy.get('[data-cy=cat-rename-to]').type(newCategory);
    cy.get('[data-cy=cat-rename-preview]').click();
    cy.get('[data-cy=cat-rename-summary]').should('have.attr', 'data-mode', 'Merge')
      .and('contain', '2 lançamentos mudam').and('contain', '1 orçamento passa para a categoria nova');
    cy.get('[data-cy=cat-rename-confirm]').click();
    cy.get('[data-cy=cat-rename-done]').should('contain', `"${oldCategory}" agora é "${newCategory}"`);

    cy.get('[data-cy=tab-transactions]').click();
    cy.contains('[data-cy=tx-row]', `A ${stamp}`).should('contain', newCategory).find('[data-cy=tx-history]').click();
    cy.get('[data-cy=tx-history-entry]').first().should('have.attr', 'data-source', 'CategoryRename')
      .and('contain', `ao renomear a categoria (${oldCategory} → ${newCategory})`);
    cy.contains('[data-cy=tx-row]', `B ${stamp}`).should('contain', newCategory);

    cy.get('[data-cy=tab-budgets]').click();
    cy.get(`[data-cy=budgets-personal] [data-cy=budget-row][data-category="${newCategory}"]`).should('exist');
    cy.get(`[data-cy=budgets-personal] [data-cy=budget-row][data-category="${oldCategory}"]`).should('not.exist');
  });
});
