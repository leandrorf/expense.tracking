import { appToday } from '../support/appDate';

// TRF-5 (ADR-0016, regra 10) e TRF-10 (edicao): a transferencia pela aba Lancamentos. O formulario troca Meio, Cartao, Categoria e
// Parcelas pela conta de destino (sem a de origem); a lista mostra a transferencia marcada, com "A -> B" e o valor em
// cor neutra, como saida ou entrada quando filtrada por uma conta; o erro da API aparece no formulario; e excluir tira
// a linha.
describe('Transferencia entre contas', () => {
  const pad = (n: number) => String(n).padStart(2, '0');
  const today = appToday();
  const iso = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;

  let stamp = 0;
  beforeEach(() => {
    stamp = Date.now();
    cy.login(Cypress.env('demoEmail'), Cypress.env('demoPassword'));
    cy.visit('/');
    cy.get('[data-cy=session-active]').should('be.visible');
  });

  it('transfere pela aba Lancamentos, mostra a linha marcada e exclui', () => {
    const checking = `E2E Corrente ${stamp}`;
    const reserve = `E2E Reserva ${stamp}`;
    cy.get('[data-cy=tab-accounts]').click();
    for (const name of [checking, reserve]) {
      cy.get('[data-cy=account-name]').clear().type(name);
      cy.get('[data-cy=account-submit]').click();
      cy.get('[data-cy=accounts-table]').contains('td', name).should('be.visible');
    }

    cy.get('[data-cy=tab-transactions]').click();
    cy.get('[data-cy=tx-account]').select(checking);
    cy.get('[data-cy=tx-type]').select('Transfer');
    cy.get('[data-cy=tx-payment-method]').should('not.exist');
    cy.get('[data-cy=tx-category]').should('not.exist');
    cy.get('[data-cy=tx-to-account]').find('option').should('not.contain', checking);
    cy.get('[data-cy=tx-to-account]').select(reserve);

    // Valor zero: o erro da API aparece com o texto da tela, e nada e gravado.
    cy.get('[data-cy=tx-amount]').clear().type('0');
    cy.get('[data-cy=tx-date]').clear().type(iso);
    cy.get('[data-cy=tx-description]').clear().type(`Reserva ${stamp}`);
    cy.get('[data-cy=tx-submit]').should('have.text', 'Transferir').click();
    cy.contains('Informe um valor de R$ 0,01').should('be.visible');

    cy.get('[data-cy=tx-amount]').clear().type('250');
    cy.get('[data-cy=tx-submit]').click();

    cy.contains('[data-cy=tx-transfer-row]', `Reserva ${stamp}`).within(() => {
      cy.get('[data-cy=tx-transfer-label]').should('have.text', 'Transferência');
      cy.get('[data-cy=tx-transfer-accounts]').should('have.text', `${checking} → ${reserve}`);
      cy.get('[data-cy=tx-transfer-value]').should('have.class', 'transfer').and('contain', '250,00').and('not.contain', '−');
    });
    // O formulario continua no tipo Transferencia, pronto para a proxima.
    cy.get('[data-cy=tx-type]').should('have.value', 'Transfer');

    // TRF-10: editar o valor (o formulario abre com a transferencia e o tipo travado).
    cy.contains('[data-cy=tx-transfer-row]', `Reserva ${stamp}`).find('[data-cy=tx-transfer-edit]').click();
    cy.get('[data-cy=tx-transfer-editing]').should('contain', `Reserva ${stamp}`);
    cy.get('[data-cy=tx-type]').should('be.disabled');
    cy.get('[data-cy=tx-amount]').should('have.value', '250').clear().type('300');
    cy.get('[data-cy=tx-submit]').should('have.text', 'Salvar alteração').click();
    cy.contains('[data-cy=tx-transfer-row]', `Reserva ${stamp}`).find('[data-cy=tx-transfer-value]').should('contain', '300,00');
    cy.get('[data-cy=tx-transfer-editing]').should('not.exist');

    cy.get('[data-cy=tx-filter-account]').select(checking);
    cy.contains('[data-cy=tx-transfer-row]', `Reserva ${stamp}`).find('[data-cy=tx-transfer-value]').should('contain', '−');
    cy.get('[data-cy=tx-filter-account]').select(reserve);
    cy.contains('[data-cy=tx-transfer-row]', `Reserva ${stamp}`).find('[data-cy=tx-transfer-value]').should('contain', '+');

    cy.contains('[data-cy=tx-transfer-row]', `Reserva ${stamp}`).find('[data-cy=tx-transfer-remove]').click();
    cy.contains('[data-cy=tx-transfer-row]', `Reserva ${stamp}`).should('not.exist');
  });
});
