import { appToday } from '../support/appDate';

// CAT (ADR-0017): regras de categorizacao. Um lancamento antigo fica em "Outros"; a regra "LOJA<stamp>" passa a
// categorizar o lancamento manual (ao sair da descricao) e a linha importada ("pela regra"); aplicada aos existentes,
// a previa mostra o antigo e o recategoriza. Trocar a categoria de um lancamento oferece criar outra regra. No fim, as
// regras sao excluidas (o demo e compartilhado pelas specs).
describe('Regras de categorizacao', () => {
  const pad = (n: number) => String(n).padStart(2, '0');
  const today = appToday();
  const iso = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;

  beforeEach(() => {
    cy.login(Cypress.env('demoEmail'), Cypress.env('demoPassword'));
    cy.visit('/');
    cy.get('[data-cy=session-active]').should('be.visible');
  });

  const row = (description: string) => cy.contains('[data-cy=tx-row]', description);
  const ruleRow = (pattern: string) => cy.get(`[data-cy=rule-row][data-pattern="${pattern}"]`);

  const statement = (stamp: number, memo: string) => {
    const ofx = [
      'OFXHEADER:100', 'DATA:OFXSGML', 'VERSION:102', 'CHARSET:1252', '',
      '<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>BRL<BANKTRANLIST>',
      `<STMTTRN><DTPOSTED>20261110<TRNAMT>-42.00<FITID>CAT-${stamp}-1<MEMO>${memo}</STMTTRN>`,
      '</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>',
    ].join('\r\n');
    return { contents: Cypress.Buffer.from(ofx, 'latin1'), fileName: 'extrato.ofx', mimeType: 'application/x-ofx' };
  };

  it('categoriza o lancamento manual e a importacao, aplica aos existentes e oferece regra ao trocar a categoria', () => {
    const stamp = Date.now();
    const account = `E2E Regras ${stamp}`;
    const pattern = `LOJA${stamp}`;
    const category = `Loja ${stamp}`;
    const old = `COMPRA LOJA${stamp} ANTIGA`;

    cy.get('[data-cy=tab-accounts]').click();
    cy.get('[data-cy=account-name]').clear().type(account);
    cy.get('[data-cy=account-submit]').click();
    cy.get('[data-cy=accounts-table]').contains('td', account).should('be.visible');

    // 1) Lancamento antigo, antes da regra.
    cy.get('[data-cy=tab-transactions]').click();
    cy.get('[data-cy=tx-account]').select(account);
    cy.get('[data-cy=tx-payment-method]').select('Pix');
    cy.get('[data-cy=tx-description]').type(old);
    cy.get('[data-cy=tx-category]').type(`Outros ${stamp}`);
    cy.get('[data-cy=tx-amount]').type('30');
    cy.get('[data-cy=tx-date]').clear().type(iso);
    cy.get('[data-cy=tx-submit]').click();
    row(old).should('contain', `Outros ${stamp}`);

    // 2) A regra, na aba Categorias; a mesma de novo e recusada.
    cy.get('[data-cy=tab-categories]').click();
    cy.get('[data-cy=rule-pattern]').type(pattern.toLowerCase());
    cy.get('[data-cy=rule-category]').type(category);
    // PMR (ADR-0024): a regra tambem define o meio da linha do extrato de conta.
    cy.get('[data-cy=rule-payment-method]').select('Boleto');
    cy.get('[data-cy=rule-submit]').click();
    ruleRow(pattern.toLowerCase()).find('[data-cy=rule-row-category]').should('have.text', category);
    ruleRow(pattern.toLowerCase()).find('[data-cy=rule-row-method]').should('contain', 'Boleto');
    cy.get('[data-cy=rule-payment-method]').select('');
    cy.get('[data-cy=rule-pattern]').type(pattern);
    cy.get('[data-cy=rule-category]').type('Outra');
    cy.get('[data-cy=rule-submit]').click();
    cy.get('[data-cy=rule-form-error]').should('contain', 'Já existe uma regra');
    cy.get('[data-cy=rule-pattern]').clear();
    cy.get('[data-cy=rule-category]').clear();

    // 3) Lancamento manual: ao sair da descricao, a categoria vem pela regra.
    cy.get('[data-cy=tab-transactions]').click();
    cy.get('[data-cy=tx-account]').select(account);
    cy.get('[data-cy=tx-payment-method]').select('Pix');
    cy.get('[data-cy=tx-description]').type(`Compra loja${stamp} centro`).blur();
    cy.get('[data-cy=tx-category]').should('have.value', category);
    cy.get('[data-cy=tx-category-suggested]').should('contain', `pela regra "${pattern.toLowerCase()}"`);
    cy.get('[data-cy=tx-amount]').type('12');
    cy.get('[data-cy=tx-date]').clear().type(iso);
    cy.get('[data-cy=tx-submit]').click();
    row(`Compra loja${stamp} centro`).should('contain', category);

    // 4) Importacao: a linha vem categorizada "pela regra" (a previa fica sem confirmar).
    cy.get('[data-cy=tab-import]').click();
    cy.get('[data-cy=import-account]').find('option').contains(account).then(($opt) => {
      cy.get('[data-cy=import-account]').select($opt.val() as string);
    });
    cy.get('[data-cy=import-payment-method]').select('Pix');
    cy.get('[data-cy=import-file]').selectFile(statement(stamp, `PAG*LOJA${stamp} FILIAL`));
    cy.get('[data-cy=import-submit]').click();
    cy.get('[data-cy=import-row]').eq(0).find('[data-cy=import-row-category]').should('have.value', category);
    cy.get('[data-cy=import-row]').eq(0).find('[data-cy=import-row-category-rule]').should('contain', pattern.toLowerCase());
    cy.get('[data-cy=import-row]').eq(0).find('[data-cy=import-row-method]').should('have.value', 'Boleto');
    cy.get('[data-cy=import-cancel]').click();

    // 5) Aplicar aos existentes: so o antigo muda.
    cy.get('[data-cy=tab-categories]').click();
    ruleRow(pattern.toLowerCase()).find('[data-cy=rule-preview]').click();
    cy.get('[data-cy=rule-preview-count]').should('have.attr', 'data-count', '1');
    cy.get('[data-cy=rule-preview-sample]').should('contain', old).and('contain', `Outros ${stamp} → ${category}`);
    cy.get('[data-cy=rule-apply]').click();
    cy.get('[data-cy=rule-notice]').should('contain', '1 lançamento recategorizado');

    cy.get('[data-cy=tab-transactions]').click();
    row(old).should('contain', category).and('not.contain', `Outros ${stamp}`);

    // 6) Trocar a categoria oferece uma regra com a descricao como trecho (editavel).
    row(old).find('[data-cy=tx-edit]').click();
    cy.get('[data-cy=tx-category]').clear().type(`Antigas ${stamp}`);
    cy.get('[data-cy=tx-submit]').click();
    cy.get('[data-cy=tx-rule-pattern]').should('have.value', old).clear().type(`ANTIGA ${stamp}`);
    cy.get('[data-cy=tx-rule-create]').click();
    cy.get('[data-cy=tx-rule-offer-result]').should('contain', `Regra "ANTIGA ${stamp}" → Antigas ${stamp} criada`);

    // Limpeza: as duas regras saem (os lancamentos ficam como estao).
    cy.get('[data-cy=tab-categories]').click();
    for (const p of [pattern.toLowerCase(), `ANTIGA ${stamp}`]) {
      ruleRow(p).find('[data-cy=rule-delete]').click();
      ruleRow(p).should('not.exist');
    }
  });
});
