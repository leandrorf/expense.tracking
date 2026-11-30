import { appToday } from '../support/appDate';

// TRF-12 (ADR-0016, regra 12): a coluna Saldo da aba Contas mostra o saldo hoje (calculado no reporting), com o
// informado embaixo. O saldo e informado com a data de ontem: ele vale no fim daquele dia (INV-13), entao so o que vem
// depois dele, como a transferencia de hoje, o muda. Uma transferencia de 1.000 da corrente para a reserva, feita pela API (a tela da transferencia
// e a TRF-5), muda o saldo hoje das duas; excluida, os saldos voltam.
describe('Saldo hoje de cada conta', () => {
  const pad = (n: number) => String(n).padStart(2, '0');
  const today = appToday();
  const iso = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  const yesterdayIso = `${yesterday.getFullYear()}-${pad(yesterday.getMonth() + 1)}-${pad(yesterday.getDate())}`;

  let stamp = 0;
  beforeEach(() => {
    stamp = Date.now();
    cy.login(Cypress.env('demoEmail'), Cypress.env('demoPassword'));
    cy.visit('/');
    cy.get('[data-cy=session-active]').should('be.visible');
  });

  const row = (name: string) => cy.contains('[data-cy=account-row]', name);

  /** Reabre a aba Contas ate o saldo hoje da conta chegar a `expected` (espera a projecao do reporting). */
  const waitForToday = (name: string, expected: string, attempts = 30): void => {
    row(name).then(($row) => {
      // So os digitos, a virgula, o ponto e o sinal: "0,00" nao pode casar com "1.000,00".
      if ($row.find('[data-cy=account-balance-today]').text().replace(/[^\d,.-]/g, '') === expected) return;
      if (attempts <= 1) throw new Error(`O saldo hoje de "${name}" nao chegou a ${expected} (projecao atrasada?).`);
      cy.wait(1_000);
      cy.get('[data-cy=tab-summary]').click();
      cy.get('[data-cy=tab-accounts]').click();
      waitForToday(name, expected, attempts - 1);
    });
  };

  it('mostra o saldo hoje com o informado embaixo, e a transferencia o move entre as contas', () => {
    const checking = `E2E Corrente ${stamp}`;
    const reserve = `E2E Reserva ${stamp}`;
    cy.get('[data-cy=tab-accounts]').click();
    for (const [name, balance] of [[checking, '5000'], [reserve, '0']] as const) {
      cy.get('[data-cy=account-name]').clear().type(name);
      cy.get('[data-cy=account-submit]').click();
      row(name).find('[data-cy=account-balance-edit]').click();
      cy.get('[data-cy=account-balance-amount]').type(balance);
      cy.get('[data-cy=account-balance-date]').clear().type(yesterdayIso);
      cy.get('[data-cy=account-balance-save]').click();
    }

    waitForToday(checking, '5.000,00');
    // O R$ do toLocaleString vem com espaco nao separavel: a conferencia olha o valor e a data.
    row(checking)
      .find('[data-cy=account-balance-informed]')
      .should('contain', 'informado:')
      .and('contain', '5.000,00')
      .and('contain', `em ${pad(yesterday.getDate())}/${pad(yesterday.getMonth() + 1)}/${yesterday.getFullYear()}`);

    // A transferencia vai pela API, com o token da sessao.
    cy.window().then((win) => {
      const token = JSON.parse(win.sessionStorage.getItem('expense.tokens')!).accessToken as string;
      const headers = { Authorization: `Bearer ${token}` };
      const gateway = Cypress.env('gatewayUrl');
      cy.request({ url: `${gateway}/api/accounts`, headers }).then(({ body }) => {
        const idOf = (name: string) => (body as { id: string; name: string }[]).find((a) => a.name === name)!.id;
        cy.request({
          method: 'POST',
          url: `${gateway}/api/transactions/transfers`,
          headers,
          body: { fromAccountId: idOf(checking), toAccountId: idOf(reserve), amount: 1000, occurredOn: iso },
        }).then(({ body: transfer }) => {
          waitForToday(checking, '4.000,00');
          waitForToday(reserve, '1.000,00');
          row(reserve).find('[data-cy=account-balance-informed]').should('contain', 'informado:').and('contain', '0,00');

          cy.request({ method: 'DELETE', url: `${gateway}/api/transactions/transfers/${(transfer as { id: string }).id}`, headers });
          waitForToday(checking, '5.000,00');
          waitForToday(reserve, '0,00');
        });
      });
    });
  });
});
