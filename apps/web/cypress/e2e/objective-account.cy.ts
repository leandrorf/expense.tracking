import { appToday } from '../support/appDate';

// TRF-11 (ADR-0016, regra 11): objetivo medido pelo saldo de uma conta. A reserva tem 1.000 de saldo informado (ontem:
// o saldo vale no fim do dia); ligada ao objetivo, o guardado vira o saldo hoje dela e os aportes saem da tela; voltar
// para os aportes traz o que foi registrado antes.
describe('Objetivo medido pelo saldo de uma conta', () => {
  const pad = (n: number) => String(n).padStart(2, '0');
  const today = appToday();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  const yesterdayIso = `${yesterday.getFullYear()}-${pad(yesterday.getMonth() + 1)}-${pad(yesterday.getDate())}`;

  beforeEach(() => {
    cy.login(Cypress.env('demoEmail'), Cypress.env('demoPassword'));
    cy.visit('/');
    cy.get('[data-cy=session-active]').should('be.visible');
  });

  it('liga a reserva ao objetivo, mostra o saldo como guardado e volta para os aportes', () => {
    const stamp = Date.now();
    const reserve = `E2E Reserva ${stamp}`;
    const objective = `Viagem ${stamp}`;

    cy.get('[data-cy=tab-accounts]').click();
    cy.get('[data-cy=account-name]').clear().type(reserve);
    cy.get('[data-cy=account-submit]').click();
    cy.contains('[data-cy=account-row]', reserve).find('[data-cy=account-balance-edit]').click();
    cy.get('[data-cy=account-balance-amount]').type('1000');
    cy.get('[data-cy=account-balance-date]').clear().type(yesterdayIso);
    cy.get('[data-cy=account-balance-save]').click();
    cy.contains('[data-cy=account-row]', reserve).find('[data-cy=account-balance-value]').should('contain', '1.000,00');

    cy.get('[data-cy=tab-goals]').click();
    cy.get('[data-cy=objective-scope]').select('personal');
    cy.get('[data-cy=objective-name]').clear().type(objective);
    cy.get('[data-cy=objective-target]').clear().type('5000');
    cy.get('[data-cy=objective-submit]').click();
    const row = () => cy.get(`[data-cy=objective-row][data-name="${objective}"]`);

    // Um aporte antes de ligar: ele volta quando a conta for desligada.
    row().find('[data-cy=contribution-open]').click();
    row().find('[data-cy=contribution-amount]').type('300');
    row().find('[data-cy=contribution-submit]').click();
    row().find('[data-cy=objective-saved]').should('contain', '300,00');

    row().find('[data-cy=objective-account-open]').click();
    row().find('[data-cy=objective-account]').select(reserve);
    row().find('[data-cy=objective-account-save]').click();
    // O rotulo ("Guardado (saldo hoje de ...)") fica no <dt>; o data-cy, no valor (<dd>).
    row().should('contain', `saldo hoje de ${reserve}`);
    row().find('[data-cy=objective-saved]').should('contain', '1.000,00');
    row().find('[data-cy=contribution-open]').should('not.exist');

    row().find('[data-cy=objective-unlink-account]').click();
    row().should('not.contain', 'saldo hoje');
    row().find('[data-cy=objective-saved]').should('contain', '300,00');
    row().find('[data-cy=objective-archive]').click(); // limpeza: o demo e compartilhado pelas specs
  });
});
