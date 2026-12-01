import { appHour, appToday } from '../support/appDate';

// ALR (ADR-0018): aviso ativo de orcamento estourado. Com um orcamento de R$ 100 no mes, o formulario de gasto avisa
// antes de salvar (80 = atencao, 130 = estourado) sem bloquear; registrado o gasto, o job do reporting (a cada 20 s no
// compose) manda o e-mail na hora para o endereco confirmado, fora do horario do resumo. No fim o e-mail do demo e
// desligado (as preferencias valem para todos os specs).
describe('Aviso ativo de orcamento estourado', () => {
  const pad = (n: number) => String(n).padStart(2, '0');
  const today = appToday();
  const iso = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
  // O resumo diario fica longe da hora atual: o unico e-mail esperado e o aviso imediato.
  const otherHour = (appHour() + 12) % 24;
  const mailpit = () => Cypress.env('mailpitUrl') as string;

  beforeEach(() => {
    cy.login(Cypress.env('demoEmail'), Cypress.env('demoPassword'));
    cy.visit('/');
    cy.get('[data-cy=session-active]').should('be.visible');
  });

  afterEach(() => {
    cy.window().then((win) => {
      const token = JSON.parse(win.sessionStorage.getItem('expense.tokens')!).accessToken as string;
      const headers = { Authorization: `Bearer ${token}` };
      const api = `${Cypress.env('gatewayUrl')}/api/reports/reminder-settings`;
      cy.request({ method: 'PUT', url: `${api}/email`, headers, body: { email: null, enabled: false, sendHour: 8 } });
      cy.request({
        method: 'PUT',
        url: api,
        headers,
        body: { leadDays: 3, invoices: true, recurrences: true, budgets: true, budgetAlerts: 'Exceeded' },
      });
    });
  });

  /** Espera um e-mail para `to` cujo texto contem `text`, e devolve o assunto e o texto dele. */
  const waitForEmail = (to: string, text: string, attempts = 60): Cypress.Chainable<{ subject: string; text: string }> =>
    cy.request(`${mailpit()}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`).then(({ body }) => {
      const ids = (body.messages as Array<{ ID: string; Subject: string }>).map((m) => m.ID);
      const read = (index: number): Cypress.Chainable<{ subject: string; text: string } | null> => {
        if (index >= ids.length) return cy.wrap(null);
        return cy.request(`${mailpit()}/api/v1/message/${ids[index]}`).then(({ body: message }) =>
          (message.Text as string).includes(text)
            ? { subject: message.Subject as string, text: message.Text as string }
            : read(index + 1),
        );
      };
      return read(0).then((found) => {
        if (found) return cy.wrap(found);
        if (attempts <= 1) throw new Error(`Nenhum e-mail com "${text}" para ${to}.`);
        cy.wait(2_000);
        return waitForEmail(to, text, attempts - 1);
      });
    });

  it('avisa no formulario antes de salvar e manda o e-mail na hora quando o orcamento estoura', () => {
    const stamp = Date.now();
    const [account, category, address] = [`E2E Alerta ${stamp}`, `Alerta ${stamp}`, `alerta-${stamp}@expense.local`];

    cy.get('[data-cy=tab-accounts]').click();
    cy.get('[data-cy=account-name]').type(account);
    cy.get('[data-cy=account-submit]').click();
    cy.get('[data-cy=accounts-table]').contains('td', account).should('be.visible');

    cy.get('[data-cy=tab-budgets]').click();
    cy.get('[data-cy=budget-category]').type(category);
    cy.get('[data-cy=budget-scope]').select('Personal');
    cy.get('[data-cy=budget-amount]').type('100');
    cy.get('[data-cy=budget-submit]').click();
    cy.get(`[data-cy=budgets-personal] [data-cy=budget-row][data-category="${category}"]`).should('exist');

    // E-mail confirmado, aviso na hora "quando estourar" (o padrao). Confirmar comeca a base do aviso imediato.
    cy.get('[data-cy=reminders-bell]').click();
    cy.get('[data-cy=reminders-settings-toggle]').click();
    cy.get('[data-cy=reminders-budget-alerts]').should('have.value', 'Exceeded');
    cy.get('[data-cy=reminders-email]').clear().type(address);
    cy.get('[data-cy=reminders-email-enabled]').check({ force: true });
    cy.get('[data-cy=reminders-email-hour]').select(String(otherHour));
    cy.get('[data-cy=reminders-settings-save]').click();
    cy.get('[data-cy=reminders-email-notice]').should('contain', `link de confirmação para ${address}`);
    waitForEmail(address, 'confirm-email?token=').then(({ text }) => {
      const link = /http:\/\/[^\s]+\/confirm-email\?token=[0-9a-f]+/.exec(text)![0];
      cy.visit(new URL(link).pathname + new URL(link).search);
    });
    cy.get('[data-cy=email-confirmation]').should('have.attr', 'data-ok', 'true');
    // Uma passada do job (20 s) grava a base com o orcamento ainda vazio.
    cy.wait(25_000);

    // Formulario: 80 de 100 fica em atencao; 130 estoura. O aviso nao impede registrar.
    cy.get('[data-cy=tab-transactions]').click();
    cy.get('[data-cy=tx-account]').select(account);
    cy.get('[data-cy=tx-payment-method]').select('Pix');
    cy.get('[data-cy=tx-description]').type(`Compra alerta ${stamp}`);
    cy.get('[data-cy=tx-category]').type(category);
    cy.get('[data-cy=tx-date]').clear().type(iso);
    cy.get('[data-cy=tx-amount]').type('80');
    cy.get('[data-cy=tx-budget-impact]').should('have.attr', 'data-health', 'Warning').and('contain', `orçamento de ${category} (PF)`);
    cy.get('[data-cy=tx-amount]').clear().type('130');
    cy.get('[data-cy=tx-budget-impact]').should('have.attr', 'data-health', 'Exceeded').and('contain', 'estourado');
    cy.get('[data-cy=tx-submit]').click();
    cy.contains('[data-cy=tx-row]', `Compra alerta ${stamp}`).should('contain', '130,00');
    cy.get('[data-cy=tx-budget-impact]').should('not.exist');

    // E-mail na hora, fora do horario do resumo.
    waitForEmail(address, `${category} (PF): estourou`).then(({ subject, text }) => {
      expect(subject).to.contain('Expense Tracking:');
      expect(text).to.contain('R$ 130,00 de R$ 100,00 (130%)');
    });
  });
});
