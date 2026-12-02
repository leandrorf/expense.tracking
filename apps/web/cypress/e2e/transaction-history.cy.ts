import { appToday } from '../support/appDate';

// HST (ADR-0019): historico de edicao dos lancamentos. Um gasto e criado, corrigido (categoria, valor e observacoes) e
// o historico mostra a edicao com o antes e o depois e a criacao; excluido, ele aparece em "ver excluidos", com o
// historico ainda legivel; restaurado, ele volta para a lista (RST).
describe('Historico de edicao dos lancamentos', () => {
  const pad = (n: number) => String(n).padStart(2, '0');
  const today = appToday();
  const iso = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;

  beforeEach(() => {
    cy.login(Cypress.env('demoEmail'), Cypress.env('demoPassword'));
    cy.visit('/');
    cy.get('[data-cy=session-active]').should('be.visible');
  });

  it('mostra a edicao com o antes e o depois, e o excluido continua com o historico', () => {
    const stamp = Date.now();
    const account = `E2E Historico ${stamp}`;
    const description = `Historico ${stamp}`;
    const row = () => cy.contains('[data-cy=tx-row]', description);

    cy.get('[data-cy=tab-accounts]').click();
    cy.get('[data-cy=account-name]').type(account);
    cy.get('[data-cy=account-submit]').click();
    cy.get('[data-cy=accounts-table]').contains('td', account).should('be.visible');

    cy.get('[data-cy=tab-transactions]').click();
    cy.get('[data-cy=tx-account]').select(account);
    cy.get('[data-cy=tx-payment-method]').select('Pix');
    cy.get('[data-cy=tx-description]').type(description);
    cy.get('[data-cy=tx-category]').type(`Antes ${stamp}`);
    cy.get('[data-cy=tx-amount]').type('40');
    cy.get('[data-cy=tx-date]').clear().type(iso);
    cy.get('[data-cy=tx-submit]').click();
    row().should('contain', `Antes ${stamp}`);

    // Correcao: categoria, valor e observacoes.
    row().find('[data-cy=tx-edit]').click();
    cy.get('[data-cy=tx-category]').clear().type(`Depois ${stamp}`);
    cy.get('[data-cy=tx-amount]').clear().type('55.5');
    cy.get('[data-cy=tx-notes]').type('corrigido');
    cy.get('[data-cy=tx-submit]').click();
    row().should('contain', `Depois ${stamp}`);

    // O historico: a edicao (mais recente) e a criacao, pela tela.
    row().find('[data-cy=tx-history]').click();
    cy.get('[data-cy=tx-history-panel] [data-cy=tx-history-entry]').should('have.length', 2);
    cy.get('[data-cy=tx-history-entry]').eq(0).should('have.attr', 'data-kind', 'Updated').and('have.attr', 'data-source', 'Manual')
      .and('contain', 'Alterado').and('contain', 'pela tela');
    cy.get('[data-cy=tx-history-change][data-field=category]').should('contain', `Categoria: Antes ${stamp} → Depois ${stamp}`);
    cy.get('[data-cy=tx-history-change][data-field=amount]').invoke('text').then((text) => {
      expect(text.replace(/\s/g, ' ')).to.contain('Valor: R$ 40,00 → R$ 55,50');
    });
    cy.get('[data-cy=tx-history-change][data-field=notes]').should('contain', 'Observações: (vazio) → corrigido');
    cy.get('[data-cy=tx-history-entry]').eq(1).should('have.attr', 'data-kind', 'Created').and('contain', 'Criado');

    // Excluido: some da lista e aparece nos excluidos, com o historico.
    row().contains('button', 'excluir').click();
    row().should('not.exist');
    cy.get('[data-cy=tx-deleted-toggle]').click();
    cy.contains('[data-cy=tx-deleted-row]', description).should('contain', 'pela tela').and('contain', account)
      .find('[data-cy=tx-deleted-history]').click();
    cy.get('[data-cy=tx-deleted] [data-cy=tx-history-entry]').should('have.length', 3)
      .first().should('have.attr', 'data-kind', 'Deleted');

    // RST (ADR-0023): restaurado, ele volta para a lista com o ultimo estado e sai dos excluidos.
    cy.contains('[data-cy=tx-deleted-row]', description).find('[data-cy=tx-deleted-restore]').click();
    cy.get('[data-cy=tx-restore-result]').should('contain', `"${description}" voltou`);
    cy.contains('[data-cy=tx-deleted-row]', description).should('not.exist');
    row().should('contain', `Depois ${stamp}`).find('[data-cy=tx-history]').click();
    cy.get('[data-cy=tx-history-panel] [data-cy=tx-history-entry]').first()
      .should('have.attr', 'data-source', 'Restore').and('contain', 'ao restaurar');
  });
});
