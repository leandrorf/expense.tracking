// TRF-7 (ADR-0016, regra 8): transferencia na importacao de extrato. No extrato da corrente, "APLICACAO" vem sugerida
// como transferencia; escolhida a reserva, vira transferencia (nao gasto). No extrato da reserva, a entrada do dia
// seguinte com o mesmo valor e o outro lado: "Ja registrada (transferencia)", fora por padrao; incluida, so guarda a
// linha. No fim ha uma transferencia so, da corrente para a reserva.
describe('Transferencia na importacao de extrato', () => {
  beforeEach(() => {
    cy.login(Cypress.env('demoEmail'), Cypress.env('demoPassword'));
    cy.visit('/');
    cy.get('[data-cy=session-active]').should('be.visible');
  });

  const statement = (stamp: number, lines: [string, string, string, string][]) => {
    const ofx = [
      'OFXHEADER:100', 'DATA:OFXSGML', 'VERSION:102', 'CHARSET:1252', '',
      '<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>BRL<BANKTRANLIST>',
      ...lines.map(([date, amount, id, memo]) =>
        `<STMTTRN><DTPOSTED>${date}<TRNAMT>${amount}<FITID>TRF-${stamp}-${id}<MEMO>${memo}</STMTTRN>`),
      '</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>',
    ].join('\r\n');
    return { contents: Cypress.Buffer.from(ofx, 'latin1'), fileName: 'extrato.ofx', mimeType: 'application/x-ofx' };
  };

  const preview = (account: string, file: ReturnType<typeof statement>) => {
    cy.get('[data-cy=tab-import]').click();
    cy.get('[data-cy=import-account]').find('option').contains(account).then(($opt) => {
      cy.get('[data-cy=import-account]').select($opt.val() as string);
    });
    cy.get('[data-cy=import-payment-method]').select('Pix');
    cy.get('[data-cy=import-file]').selectFile(file);
    cy.get('[data-cy=import-submit]').click();
    cy.get('[data-cy=import-preview]').should('be.visible');
  };

  it('vira transferencia no extrato da corrente e reconhece o outro lado no da reserva', () => {
    const stamp = Date.now();
    const checking = `E2E Corrente ${stamp}`;
    const reserve = `E2E Reserva ${stamp}`;
    const amount = (100 + (stamp % 90000) / 100).toFixed(2);
    cy.get('[data-cy=tab-accounts]').click();
    for (const name of [checking, reserve]) {
      cy.get('[data-cy=account-name]').clear().type(name);
      cy.get('[data-cy=account-submit]').click();
      cy.get('[data-cy=accounts-table]').contains('td', name).should('be.visible');
    }

    // 1) Extrato da corrente: a aplicacao vem como transferencia; escolhida a reserva, nada fica sem categoria.
    preview(checking, statement(stamp, [
      ['20261110', `-${amount}`, '1', `APLICACAO POUPANCA E2E ${stamp}`],
      ['20261110', '-18.50', '2', `PADARIA E2E ${stamp}`],
    ]));
    cy.get('[data-cy=import-row]').eq(0).should('have.attr', 'data-transfer', 'true')
      .find('[data-cy=import-row-transfer-account]').select(reserve);
    cy.get('[data-cy=import-row]').eq(1).find('[data-cy=import-row-category]').clear().type(`Padaria ${stamp}`);
    cy.get('[data-cy=import-pending-count]').should('contain', '1 transferência(s)').and('not.contain', 'sem categoria');
    cy.get('[data-cy=import-confirm]').should('be.enabled').click();
    cy.get('[data-cy=import-result]').should('be.visible');

    // 2) Extrato da reserva: a entrada do dia seguinte e o outro lado, fora por padrao.
    cy.get('[data-cy=import-new]').click();
    preview(reserve, statement(stamp, [['20261111', amount, '3', `TED RECEBIDA E2E ${stamp}`]]));
    cy.get('[data-cy=import-row]').eq(0).should('have.attr', 'data-status', 'TransferRegistered')
      .and('contain', 'Já registrada (transferência)');
    cy.get('[data-cy=import-row]').eq(0).find('[data-cy=import-row-include]').should('not.be.checked').check();
    cy.get('[data-cy=import-confirm]').should('be.enabled').click();
    cy.get('[data-cy=import-result]').should('be.visible');

    // 3) Uma transferencia so, da corrente para a reserva; a aplicacao nao virou gasto.
    cy.get('[data-cy=tab-transactions]').click();
    cy.get('[data-cy=tx-transfer-row]').filter(`:contains("APLICACAO POUPANCA E2E ${stamp}")`).should('have.length', 1)
      .find('[data-cy=tx-transfer-accounts]').should('have.text', `${checking} → ${reserve}`);
    cy.contains('[data-cy=tx-row]', `APLICACAO POUPANCA E2E ${stamp}`).should('not.exist');
    cy.contains('[data-cy=tx-row]', `TED RECEBIDA E2E ${stamp}`).should('not.exist');
    cy.contains('[data-cy=tx-row]', `PADARIA E2E ${stamp}`).should('exist');
  });
});
