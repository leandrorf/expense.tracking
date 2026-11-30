import { appToday } from '../support/appDate';

// TRF-8 (ADR-0016, regra 9): um gasto na corrente e uma receita na reserva, com o mesmo valor e um dia de diferenca,
// aparecem em "Lancamentos que parecem transferencias"; convertidos, os dois lancamentos somem da lista e a
// transferencia aparece no lugar, com a data e a descricao do gasto. O valor vem do carimbo da execucao, para o par
// nao se confundir com dados de outras specs do demo.
describe('Converter um par gasto + receita em transferencia', () => {
  const pad = (n: number) => String(n).padStart(2, '0');
  const today = appToday();
  const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);

  let stamp = 0;
  beforeEach(() => {
    stamp = Date.now();
    cy.login(Cypress.env('demoEmail'), Cypress.env('demoPassword'));
    cy.visit('/');
    cy.get('[data-cy=session-active]').should('be.visible');
  });

  it('sugere o par, converte e a lista mostra a transferencia no lugar dos dois lancamentos', () => {
    const checking = `E2E Corrente ${stamp}`;
    const reserve = `E2E Reserva ${stamp}`;
    const amount = (100 + (stamp % 90000) / 100).toFixed(2);
    const shown = Number(amount).toLocaleString('pt-BR', { minimumFractionDigits: 2 });
    cy.get('[data-cy=tab-accounts]').click();
    for (const name of [checking, reserve]) {
      cy.get('[data-cy=account-name]').clear().type(name);
      cy.get('[data-cy=account-submit]').click();
      cy.get('[data-cy=accounts-table]').contains('td', name).should('be.visible');
    }

    cy.get('[data-cy=tab-transactions]').click();
    const launch = (account: string, type: 'Expense' | 'Income', description: string, day: Date) => {
      cy.get('[data-cy=tx-account]').select(account);
      cy.get('[data-cy=tx-type]').select(type);
      cy.get('[data-cy=tx-payment-method]').select('Pix');
      cy.get('[data-cy=tx-description]').clear().type(description);
      cy.get('[data-cy=tx-category]').clear().type('Reserva');
      cy.get('[data-cy=tx-amount]').clear().type(amount);
      cy.get('[data-cy=tx-date]').clear().type(iso(day));
      cy.get('[data-cy=tx-submit]').click();
      cy.get('[data-cy=tx-table]').contains('tr', description).should('be.visible');
    };
    launch(checking, 'Expense', `Pix reserva ${stamp}`, yesterday);
    launch(reserve, 'Income', `Pix recebido ${stamp}`, today);

    cy.contains('[data-cy=tx-pair]', `Pix reserva ${stamp}`)
      .should('contain', `Pix recebido ${stamp}`)
      .and('contain', shown)
      .find('[data-cy=tx-pair-convert]')
      .click();

    cy.contains('[data-cy=tx-transfer-row]', `Pix reserva ${stamp}`).within(() => {
      cy.get('[data-cy=tx-transfer-accounts]').should('have.text', `${checking} → ${reserve}`);
      cy.root().should('contain', iso(yesterday)).and('contain', shown);
    });
    cy.contains('[data-cy=tx-row]', `Pix reserva ${stamp}`).should('not.exist');
    cy.contains('[data-cy=tx-row]', `Pix recebido ${stamp}`).should('not.exist');
    cy.contains('[data-cy=tx-pair]', `Pix reserva ${stamp}`).should('not.exist');

    // Limpeza: o demo e compartilhado pelas specs.
    cy.contains('[data-cy=tx-transfer-row]', `Pix reserva ${stamp}`).find('[data-cy=tx-transfer-remove]').click();
    cy.contains('[data-cy=tx-transfer-row]', `Pix reserva ${stamp}`).should('not.exist');
  });
});
