import { appToday } from '../support/appDate';

// IRF (ADR-0020): relatorio de apoio para o imposto de renda (PF). Um gasto no plano de saude aparece em "sem
// associacao" com a sugestao do codigo 26; associado (com o beneficiario), entra em "Pagamentos efetuados"; o ZIP do
// ano baixa. No fim a associacao e excluida (o demo e compartilhado pelas specs).
describe('Imposto de renda (PF)', () => {
  const pad = (n: number) => String(n).padStart(2, '0');
  const today = appToday();
  const iso = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
  const year = String(today.getFullYear());

  beforeEach(() => {
    cy.login(Cypress.env('demoEmail'), Cypress.env('demoPassword'));
    cy.visit('/');
    cy.get('[data-cy=session-active]').should('be.visible');
  });

  it('sugere o codigo, associa a categoria, mostra o pagamento e baixa o arquivo do ano', () => {
    const stamp = Date.now();
    const account = `E2E IR ${stamp}`;
    const category = `Plano de saúde ${stamp}`;
    const beneficiary = `Unimed E2E ${stamp}`;

    cy.get('[data-cy=tab-accounts]').click();
    cy.get('[data-cy=account-name]').type(account);
    cy.get('[data-cy=account-submit]').click();
    cy.get('[data-cy=accounts-table]').contains('td', account).should('be.visible');

    cy.get('[data-cy=tab-transactions]').click();
    cy.get('[data-cy=tx-account]').select(account);
    cy.get('[data-cy=tx-payment-method]').select('Pix');
    cy.get('[data-cy=tx-description]').type(`Mensalidade ${stamp}`);
    cy.get('[data-cy=tx-category]').type(category);
    cy.get('[data-cy=tx-amount]').type('300');
    cy.get('[data-cy=tx-date]').clear().type(iso);
    cy.get('[data-cy=tx-submit]').click();
    cy.contains('[data-cy=tx-row]', `Mensalidade ${stamp}`).should('exist');

    // O ano atual; o gasto chega a projecao em alguns segundos ("atualizar" ate aparecer).
    cy.get('[data-cy=tab-tax]').click();
    cy.get('[data-cy=tax-year]').select(year);
    cy.get('[data-cy=tax-notice]').should('contain', 'Não substitui os informes');
    const waitForCategory = (attempts = 20) => {
      cy.get('body').then(($body) => {
        if ($body.find(`[data-cy=tax-unmapped-row][data-category="${category}"]`).length > 0) return;
        if (attempts <= 1) throw new Error(`A categoria "${category}" nao apareceu.`);
        cy.wait(1_500);
        cy.get('[data-cy=tax-refresh]').click();
        waitForCategory(attempts - 1);
      });
    };
    waitForCategory();

    const unmapped = () => cy.get(`[data-cy=tax-unmapped-row][data-category="${category}"]`);
    unmapped().find('[data-cy=tax-unmapped-suggestion]').should('contain', '26 - Planos de saúde no Brasil');
    unmapped().find('[data-cy=tax-unmapped-associate]').click();
    cy.get('[data-cy=tax-mapping-kind]').should('have.value', 'Payment');
    cy.get('[data-cy=tax-mapping-code]').should('have.value', '26');
    cy.get('[data-cy=tax-mapping-party-name]').type(beneficiary);
    cy.get('[data-cy=tax-mapping-save]').click();

    unmapped().should('not.exist');
    cy.contains('[data-cy=tax-payment-row]', beneficiary).should('have.attr', 'data-code', '26')
      .find('[data-cy=tax-payment-total]').invoke('text').then((text) => {
        expect(text.replace(/\s/g, ' ')).to.contain('R$ 300,00');
      });
    cy.contains('[data-cy=tax-asset-row]', account).should('contain', 'sem saldo informado');

    cy.intercept('GET', '**/api/reports/tax/annual/export*').as('export');
    cy.get('[data-cy=tax-download]').click();
    cy.wait('@export').then(({ response }) => {
      expect(response!.statusCode).to.eq(200);
      expect(response!.headers['content-type']).to.contain('application/zip');
    });

    // Limpeza: a associacao sai (o lancamento fica).
    cy.get(`[data-cy=tax-mapping-row][data-category="${category}"]`).find('[data-cy=tax-mapping-delete]').click();
    cy.get(`[data-cy=tax-mapping-row][data-category="${category}"]`).should('not.exist');
  });
});
