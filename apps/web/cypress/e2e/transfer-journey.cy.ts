import { appToday } from '../support/appDate';

// TRF-6 (ADR-0016): a jornada da transferencia entre contas, pelas telas. Uma corrente e uma reserva PF e uma conta PJ,
// com saldo informado. Transferir 1.000 da corrente para a reserva muda o saldo hoje das duas (aba Contas) e nao mexe
// no Resumo, na meta do mes nem no resultado da previsao. Transferir 3.000 de pro-labore da PJ para a PF sobe o
// resultado do PF e desce o do PJ na previsao, com o total igual. Excluidas as duas, tudo volta. O demo acumula dados
// de outras specs: a jornada compara cada numero com ele mesmo antes da transferencia.
describe('Jornada da transferencia entre contas', () => {
  const pad = (n: number) => String(n).padStart(2, '0');
  const today = appToday();
  const iso = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
  const month = iso.slice(0, 7);
  // O saldo informado vale no fim do dia (INV-13): fica com a data de ontem, para a transferencia de hoje o mudar.
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  const yesterdayIso = `${yesterday.getFullYear()}-${pad(yesterday.getMonth() + 1)}-${pad(yesterday.getDate())}`;
  const cents = (v: number) => Math.round(v * 100);

  interface Numbers {
    personal: number;
    business: number;
    goal: number;
    expense: number;
    income: number;
  }

  let stamp = 0;
  beforeEach(() => {
    stamp = Date.now();
    cy.login(Cypress.env('demoEmail'), Cypress.env('demoPassword'));
    cy.visit('/');
    cy.get('[data-cy=session-active]').should('be.visible');
  });

  /** Resultado do mes por escopo (previsao), resultado da meta PF e totais do Resumo do mes, pela API. */
  const numbers = (): Cypress.Chainable<Numbers> =>
    cy.window().then((win) => {
      const token = JSON.parse(win.sessionStorage.getItem('expense.tokens')!).accessToken as string;
      const headers = { Authorization: `Bearer ${token}` };
      const gateway = Cypress.env('gatewayUrl');
      return cy.request({ url: `${gateway}/api/reports/cash-forecast?months=1`, headers }).then(({ body: forecast }) =>
        cy.request({ url: `${gateway}/api/goals/monthly/status`, headers }).then(({ body: goal }) =>
          cy
            .request({ url: `${gateway}/api/reports/summary?from=${month}-01&to=${iso}`, headers })
            .then(({ body: summary }) => ({
              personal: cents(forecast.months[0].personal.result),
              business: cents(forecast.months[0].business.result),
              goal: cents(goal.personal.result),
              expense: cents(summary.totalExpense),
              income: cents(summary.totalIncome),
            })),
        ),
      );
    });

  /** Repete a leitura ate `ok` (espera a projecao do reporting). */
  const waitForNumbers = (ok: (n: Numbers) => boolean, what: string, attempts = 30): Cypress.Chainable<Numbers> =>
    numbers().then((n) => {
      if (ok(n)) return cy.wrap(n);
      if (attempts <= 1) throw new Error(`${what} nao aconteceu (projecao atrasada?): ${JSON.stringify(n)}`);
      cy.wait(1_000);
      return waitForNumbers(ok, what, attempts - 1);
    });

  const row = (name: string) => cy.contains('[data-cy=account-row]', name);

  /** Reabre a aba Contas ate o saldo hoje da conta chegar a `expected` (so os digitos: "0,00" nao casa com "1.000,00"). */
  const waitForToday = (name: string, expected: string, attempts = 30): void => {
    row(name).then(($row) => {
      if ($row.find('[data-cy=account-balance-today]').text().replace(/[^\d,.-]/g, '') === expected) return;
      if (attempts <= 1) throw new Error(`O saldo hoje de "${name}" nao chegou a ${expected} (projecao atrasada?).`);
      cy.wait(1_000);
      cy.get('[data-cy=tab-summary]').click();
      cy.get('[data-cy=tab-accounts]').click();
      waitForToday(name, expected, attempts - 1);
    });
  };

  const transfer = (from: string, to: string, amount: string, description: string) => {
    cy.get('[data-cy=tab-transactions]').click();
    cy.get('[data-cy=tx-account]').select(from);
    cy.get('[data-cy=tx-type]').select('Transfer');
    cy.get('[data-cy=tx-to-account]').select(to);
    cy.get('[data-cy=tx-amount]').clear().type(amount);
    cy.get('[data-cy=tx-date]').clear().type(iso);
    cy.get('[data-cy=tx-description]').clear().type(description);
    cy.get('[data-cy=tx-submit]').click();
    cy.contains('[data-cy=tx-transfer-row]', description).should('be.visible');
  };

  it('move os saldos no mesmo escopo, o resultado entre PF e PJ, e volta ao excluir', () => {
    const checking = `E2E Corrente ${stamp}`;
    const reserve = `E2E Reserva ${stamp}`;
    const company = `E2E Empresa ${stamp}`;
    cy.get('[data-cy=tab-accounts]').click();
    for (const [name, scope, balance] of [
      [checking, 'Personal', '5000'],
      [reserve, 'Personal', '0'],
      [company, 'Business', '20000'],
    ] as const) {
      cy.get('[data-cy=account-name]').clear().type(name);
      cy.get('[data-cy=account-scope]').select(scope);
      cy.get('[data-cy=account-submit]').click();
      row(name).find('[data-cy=account-balance-edit]').click();
      cy.get('[data-cy=account-balance-amount]').type(balance);
      cy.get('[data-cy=account-balance-date]').clear().type(yesterdayIso);
      cy.get('[data-cy=account-balance-save]').click();
    }
    waitForToday(checking, '5.000,00');

    numbers().then((before) => {
      // 1) Corrente -> reserva (mesmo escopo): so os saldos das duas contas mudam.
      transfer(checking, reserve, '1000', `Reserva ${stamp}`);
      cy.get('[data-cy=tab-accounts]').click();
      waitForToday(checking, '4.000,00');
      waitForToday(reserve, '1.000,00');
      numbers().then((after) => expect(after, 'Resumo, meta e previsao no mesmo escopo').to.deep.equal(before));

      // 2) Pro-labore PJ -> PF: o resultado do PF sobe 3.000 e o do PJ desce 3.000 na previsao (o total fica igual).
      transfer(company, checking, '3000', `Pro-labore ${stamp}`);
      waitForNumbers(
        (n) => n.personal === before.personal + 300000 && n.business === before.business - 300000,
        'O pro-labore mover o resultado entre PF e PJ',
      ).then((n) => {
        expect(n.goal, 'meta PF acompanha o resultado').to.equal(before.goal + 300000);
        expect([n.expense, n.income], 'Resumo sem receita nem gasto novo').to.deep.equal([before.expense, before.income]);
      });
      cy.get('[data-cy=tab-forecast]').click();
      cy.get('[data-cy=forecast-scope]').select('personal');
      cy.get(`[data-cy=forecast-row][data-month=${month}] [data-cy=forecast-transfers-in]`).should('contain', '3.000,00');
      cy.get('[data-cy=forecast-scope]').select('business');
      cy.get(`[data-cy=forecast-row][data-month=${month}] [data-cy=forecast-transfers-out]`).should('contain', '3.000,00');

      // 3) Excluidas as duas, tudo volta.
      cy.get('[data-cy=tab-transactions]').click();
      for (const description of [`Reserva ${stamp}`, `Pro-labore ${stamp}`]) {
        cy.contains('[data-cy=tx-transfer-row]', description).find('[data-cy=tx-transfer-remove]').click();
        cy.contains('[data-cy=tx-transfer-row]', description).should('not.exist');
      }
      waitForNumbers(
        (n) => n.personal === before.personal && n.business === before.business,
        'O resultado voltar ao de antes',
      );
      cy.get('[data-cy=tab-accounts]').click();
      waitForToday(checking, '5.000,00');
      waitForToday(reserve, '0,00');
      waitForToday(company, '20.000,00');
    });
  });
});
