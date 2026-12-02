import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Paper from '@mui/material/Paper';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { accountsApi } from '../api/accounts';
import { budgetsApi, type BudgetImpact } from '../api/budgets';
import { CATEGORY_RULE_ERRORS, categoryRulesApi } from '../api/categoryRules';
import { ApiError } from '../api/client';
import { transactionsApi } from '../api/transactions';
import { TRANSFER_ERRORS, transfersApi, type Transfer, type TransferCandidate } from '../api/transfers';
import type { Account, CreditCard, PaymentMethod, Transaction } from '../api/types';
import { CategoryDatalist, useCategorySuggestions } from './useCategorySuggestions';
import { DeletedTransactions, HistoryPanel, type HistoryLabels } from './TransactionHistory';
import { DateField, Field, Notice, RowForm, SelectField, TableBox, TextAction } from '../ui';
import { todayIso } from '../appDate';

const today = todayIso;

/** ALR-3: "Com este gasto, o orçamento de Mercado (PF) vai a R$ 1.050,00 de R$ 1.000,00 (105%): estourado." */
function budgetImpactText(i: BudgetImpact): string {
  const money = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: i.currency || 'BRL' });
  const scope = i.scope === 'Business' ? 'PJ' : 'PF';
  const [year, month] = i.month.split('-');
  const situation =
    i.healthAfter === 'Exceeded' ? (i.healthBefore === 'Exceeded' ? 'já estava estourado' : 'estourado') : 'em atenção';
  return (
    `Com este gasto, o orçamento de ${i.category} (${scope}) de ${month}/${year} vai a ${money(i.spentAfter)} ` +
    `de ${money(i.limit)} (${i.percentAfter.toLocaleString('pt-BR')}%): ${situation}. Você ainda pode registrar.`
  );
}

/** CAT-7: mesma categoria pela chave do reporting (sem maiusculas, acentos e espacos extras). */
const categoryKey = (c: string) => c.normalize('NFD').replace(/\p{M}/gu, '').trim().replace(/\s+/g, ' ').toLowerCase();
const sameCategory = (a: string, b: string) => categoryKey(a) === categoryKey(b);

/** LNC-2: gasto ou receita; TRF-5 (ADR-0016, regra 10): ou transferência entre duas contas. */
type EntryType = 'Expense' | 'Income' | 'Transfer';

/** Uma linha da lista: lançamento ou transferência (TRF-5), pela data. */
type Row = { kind: 'transaction'; date: string; item: Transaction } | { kind: 'transfer'; date: string; item: Transfer };

/** REC-10: `onRepeat` abre a aba Recorrências com o lançamento como modelo ("repetir todo mês"). */
export function TransactionsView({
  onRepeat,
  editId = null,
  onEditOpened,
}: {
  onRepeat?: (t: Transaction) => void;
  /** RCN-6: abre este lançamento em edição (atalho da conferência da fatura). */
  editId?: string | null;
  onEditOpened?: () => void;
} = {}) {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [cards, setCards] = useState<CreditCard[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  // TRF-5: transferências entre contas, na mesma lista (nunca são lançamentos).
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  // TRF-8: pares gasto + receita que parecem transferencias registradas como dois lancamentos.
  const [candidates, setCandidates] = useState<TransferCandidate[]>([]);
  const [converting, setConverting] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [filterAccount, setFilterAccount] = useState('');

  const [accountId, setAccountId] = useState('');
  // LNC-2 (ADR-0007, decisao 7): gasto ou receita; receita nunca e parcelada. TRF-5: ou transferencia.
  const [type, setType] = useState<EntryType>('Expense');
  // TRF-5: conta de destino da transferencia (a de origem e a `accountId`).
  const [toAccountId, setToAccountId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('');
  const [creditCardId, setCreditCardId] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('');
  const [amount, setAmount] = useState('');
  // INV-5: parcelas so no cartao de credito (o debito tambem exige cartao, mas e sempre a vista).
  const [installments, setInstallments] = useState(1);
  const [occurredOn, setOccurredOn] = useState(today());
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  // LNC-5 (ADR-0007): lancamento em edicao (o formulario e o mesmo da criacao) e o aviso de conflito.
  const [editing, setEditing] = useState<Transaction | null>(null);
  // TRF-10: transferencia em edicao (o formulario e o mesmo, no tipo Transferencia).
  const [editingTransfer, setEditingTransfer] = useState<Transfer | null>(null);
  const [conflict, setConflict] = useState(false);
  // LNC-7: lancamentos marcados na lista para recategorizar de uma vez.
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkCategory, setBulkCategory] = useState('');
  const [bulkSubmitting, setBulkSubmitting] = useState(false);
  const [bulkOutcome, setBulkOutcome] = useState<BulkOutcome | null>(null);
  const { categories, remember } = useCategorySuggestions();
  // CAT-4 (ADR-0017, decisao 5): de onde veio a categoria preenchida sozinha ("pela regra ...", "pelo historico").
  const [suggestedFrom, setSuggestedFrom] = useState<string | null>(null);
  const categoryRef = useRef(category);
  categoryRef.current = category;
  // HNM (ADR-0025): quem entrou na categoria depois de sair da descricao ja esta escolhendo; a sugestao que chega
  // depois nao mexe no campo (senao o que a pessoa digita vai colado na sugestao).
  const categoryTouchedRef = useRef(false);
  // CAT-7: depois de mudar a categoria na edicao, a oferta de criar uma regra com a descricao como trecho.
  const [ruleOffer, setRuleOffer] = useState<{ pattern: string; category: string } | null>(null);
  const [ruleOfferBusy, setRuleOfferBusy] = useState(false);
  const [ruleOfferMessage, setRuleOfferMessage] = useState<{ ok: boolean; text: string } | null>(null);
  // ALR-3 (ADR-0018, decisao 2): orcamentos que este gasto deixa em Atencao ou estourados, antes de salvar.
  const [budgetImpacts, setBudgetImpacts] = useState<BudgetImpact[]>([]);
  // HST-4 (ADR-0019): o lancamento com o historico aberto; e a revisao que recarrega os excluidos.
  const [historyOf, setHistoryOf] = useState<string | null>(null);
  const [listRevision, setListRevision] = useState(0);

  const requiresCard = useMemo(
    () => paymentMethods.find((m) => m.code === paymentMethod)?.requiresCard ?? false,
    [paymentMethods, paymentMethod],
  );

  async function loadRefData() {
    const [accs, crds, methods] = await Promise.all([
      accountsApi.list(),
      accountsApi.listCards(),
      accountsApi.paymentMethods(),
    ]);
    setAccounts(accs);
    setCards(crds);
    setPaymentMethods(methods);
    if (!accountId && accs.length > 0) setAccountId(accs[0].id);
    setPaymentMethod((current) => current || methods[0]?.code || '');
  }

  async function loadTransactions() {
    const filters = filterAccount ? { accountId: filterAccount } : {};
    const [items, moved, pairs] = await Promise.all([
      transactionsApi.list(filters),
      transfersApi.list(filters),
      // A sugestao nao pode derrubar a lista: sem ela, a aba continua como antes.
      transfersApi.candidates().catch(() => [] as TransferCandidate[]),
    ]);
    setTransactions(items);
    setTransfers(moved);
    setListRevision((r) => r + 1);
    setCandidates(pairs);
    // A selecao so guarda o que continua na lista (filtro trocado, excluido...).
    const visible = new Set(items.map((t) => t.id));
    setSelected((current) => new Set([...current].filter((id) => visible.has(id))));
  }

  async function loadAll() {
    setLoading(true);
    setError(null);
    try {
      await loadRefData();
      await loadTransactions();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void loadTransactions().catch((err) => setError(messageOf(err)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterAccount]);

  // RCN-6: o atalho da conferência abre o lançamento em edição (depois de carregar contas e cartões).
  useEffect(() => {
    if (!editId || loading) return;
    transactionsApi
      .get(editId)
      .then(startEdit)
      .catch((err) => setError(messageOf(err)))
      .finally(() => onEditOpened?.());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editId, loading]);

  // HST-4: nomes de contas, cartoes e meios para o historico e os excluidos.
  const historyLabels: HistoryLabels = {
    account: (id) => accounts.find((a) => a.id === id)?.name ?? 'conta removida',
    card: (id) => {
      const card = cards.find((c) => c.id === id);
      return card ? `${card.label} •••• ${card.lastFourDigits}` : 'cartão removido';
    },
    paymentMethod: (code) => paymentMethods.find((m) => m.code === code)?.name ?? code,
  };

  const canSplit = paymentMethod === 'CreditCard' && type === 'Expense';
  const isTransfer = type === 'Transfer';
  const origin = accounts.find((a) => a.id === accountId);
  // TRF-5 (ADR-0016, regra 2): destino ativo, da mesma moeda e diferente da origem.
  const destinations = accounts.filter((a) => a.isActive && a.id !== accountId && a.currency === origin?.currency);

  useEffect(() => {
    if (!isTransfer) return;
    if (!destinations.some((a) => a.id === toAccountId)) setToAccountId(destinations[0]?.id ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isTransfer, accountId, accounts]);

  function resetForm() {
    setEditing(null);
    setEditingTransfer(null);
    setType('Expense');
    setDescription('');
    setNotes('');
    setCategory('');
    setSuggestedFrom(null);
    setAmount('');
    setInstallments(1);
    setCreditCardId('');
    setOccurredOn(today());
  }

  /** Abre o formulario com o lancamento (a conta fica travada: ela nao muda). */
  function startEdit(t: Transaction) {
    setEditing(t);
    setAccountId(t.accountId);
    setType(t.type);
    setPaymentMethod(t.paymentMethod);
    setCreditCardId(t.creditCardId ?? '');
    setDescription(t.description);
    setCategory(t.category);
    setSuggestedFrom(null);
    setAmount(String(t.amount));
    setInstallments(t.installments);
    setOccurredOn(t.occurredOn);
    setNotes(t.notes ?? '');
    setError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /** TRF-10: abre o formulario com a transferencia (contas, valor, data e textos podem mudar). */
  function startEditTransfer(t: Transfer) {
    setEditing(null);
    setEditingTransfer(t);
    setType('Transfer');
    setAccountId(t.fromAccountId);
    setToAccountId(t.toAccountId);
    setAmount(String(t.amount));
    setOccurredOn(t.occurredOn);
    setDescription(t.description ?? '');
    setNotes(t.notes ?? '');
    setError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function cancelEdit() {
    setConflict(false);
    resetForm();
  }

  async function handleSubmit() {
    if (isTransfer) {
      await handleTransfer();
      return;
    }
    setSubmitting(true);
    setError(null);
    setConflict(false);
    const input = {
      accountId,
      type,
      paymentMethod,
      creditCardId: requiresCard && creditCardId ? creditCardId : undefined,
      description,
      category,
      amount: Number(amount),
      occurredOn,
      installments: canSplit ? installments : undefined,
      notes: notes.trim() || undefined,
    };
    try {
      if (editing) {
        await transactionsApi.update(editing.id, { ...input, version: editing.version });
        // CAT-7: a categoria mudou; oferece uma regra para os proximos com essa descricao.
        if (sameCategory(editing.category, category)) {
          setRuleOffer(null);
        } else {
          setRuleOffer({ pattern: description.trim(), category: category.trim() });
          setRuleOfferMessage(null);
        }
      } else {
        await transactionsApi.create(input);
      }
      remember(category);
      resetForm();
      await loadTransactions();
    } catch (err) {
      if (editing && err instanceof ApiError && err.code === 'transaction.concurrency_conflict') {
        // Outra aba salvou antes: mostra o que esta gravado agora, sem sobrescrever.
        try {
          startEdit(await transactionsApi.get(editing.id));
          setConflict(true);
        } catch (reloadErr) {
          setError(messageOf(reloadErr));
        }
      } else {
        setError(messageOf(err));
      }
    } finally {
      setSubmitting(false);
    }
  }

  /**
   * CAT-4 (ADR-0017, decisao 5): ao sair da descricao de um lancamento novo com a categoria vazia, preenche pela regra
   * vencedora ou pelo historico. Nunca sobrescreve o que foi digitado; a sugestao e conveniencia (falha = nada).
   */
  async function suggestCategory() {
    if (editing || isTransfer || categoryRef.current.trim() || !description.trim() || !accountId) return;
    categoryTouchedRef.current = false;
    try {
      const suggestion = await categoryRulesApi.suggest(description.trim(), type as 'Expense' | 'Income', accountId);
      if (!suggestion.category || categoryRef.current.trim() || categoryTouchedRef.current) return;
      setCategory(suggestion.category);
      setSuggestedFrom(suggestion.source === 'rule' ? `pela regra "${suggestion.rulePattern}"` : 'pelo histórico');
    } catch {
      // Sem sugestao, o formulario segue como antes.
    }
  }

  /** CAT-7: cria a regra oferecida depois de mudar a categoria de um lancamento. */
  async function createOfferedRule() {
    if (!ruleOffer) return;
    setRuleOfferBusy(true);
    try {
      const rule = await categoryRulesApi.create({ pattern: ruleOffer.pattern, category: ruleOffer.category, type: null, accountId: null });
      setRuleOffer(null);
      setRuleOfferMessage({
        ok: true,
        text: `Regra "${rule.pattern}" → ${rule.category} criada. Ela vale para as próximas importações e lançamentos; veja na aba Categorias.`,
      });
    } catch (err) {
      setRuleOfferMessage({
        ok: false,
        text: err instanceof ApiError ? (CATEGORY_RULE_ERRORS[err.code] ?? err.message) : messageOf(err),
      });
    } finally {
      setRuleOfferBusy(false);
    }
  }

  /**
   * ALR-3 (ADR-0018, decisao 2): com conta, categoria, valor e data de um gasto, pergunta ao reporting como ficam os
   * orcamentos (na edicao, sem o gasto como esta gravado). So avisa (Atencao ou Estourado); nunca bloqueia, e uma falha
   * so deixa o formulario sem o aviso.
   */
  useEffect(() => {
    const value = Number(amount);
    const account = accounts.find((a) => a.id === accountId);
    if (type !== 'Expense' || !category.trim() || !(value > 0) || !occurredOn || !account) {
      setBudgetImpacts([]);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      const added = [{ scope: account.scope, category: category.trim(), amount: value, date: occurredOn, currency: account.currency }];
      const removed =
        editing && editing.type === 'Expense'
          ? [{ scope: account.scope, category: editing.category, amount: editing.amount, date: editing.occurredOn, currency: account.currency }]
          : [];
      budgetsApi
        .impact(added, removed)
        .then((impacts) => {
          if (!cancelled) setBudgetImpacts(impacts.filter((i) => i.healthAfter !== 'OnTrack'));
        })
        .catch(() => !cancelled && setBudgetImpacts([]));
    }, 400);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [type, category, amount, occurredOn, accountId, accounts, editing]);

  /** TRF-5: registra a transferencia (a origem e a conta do formulario). */
  async function handleTransfer() {
    setSubmitting(true);
    setError(null);
    const input = {
      fromAccountId: accountId,
      toAccountId,
      amount: Number(amount),
      occurredOn,
      description: description.trim() || undefined,
      notes: notes.trim() || undefined,
    };
    try {
      if (editingTransfer) {
        await transfersApi.update(editingTransfer.id, { ...input, version: editingTransfer.version });
      } else {
        await transfersApi.create(input);
      }
      resetForm();
      setType('Transfer');
      await loadTransactions();
    } catch (err) {
      setError(transferMessageOf(err));
      // TRF-10: outra aba salvou antes (ou excluiu): a lista volta com o que esta gravado, sem sobrescrever.
      if (editingTransfer && err instanceof ApiError && (err.code === 'transfer.concurrency_conflict' || err.code === 'transfer.not_found')) {
        resetForm();
        setType('Transfer');
        await loadTransactions().catch(() => undefined);
      }
    } finally {
      setSubmitting(false);
    }
  }

  /** TRF-8: os dois lancamentos viram uma transferencia; um conflito recarrega a lista com o que esta gravado. */
  async function handleConvert(pair: TransferCandidate) {
    setConverting(pair.expense.id);
    setError(null);
    try {
      await transfersApi.fromPair(pair);
    } catch (err) {
      setError(transferMessageOf(err));
    } finally {
      setConverting(null);
    }
    await loadTransactions().catch((err) => setError(messageOf(err)));
  }

  async function handleRemoveTransfer(id: string) {
    try {
      await transfersApi.remove(id);
      if (editingTransfer?.id === id) cancelEdit();
      await loadTransactions();
    } catch (err) {
      setError(transferMessageOf(err));
    }
  }

  async function handleRemove(id: string) {
    try {
      await transactionsApi.remove(id);
      if (editing?.id === id) cancelEdit();
      // RST: o painel nao fica "aberto" para um id que saiu da lista (restaurado, ele volta com o mesmo id).
      if (historyOf === id) setHistoryOf(null);
      await loadTransactions();
    } catch (err) {
      setError(messageOf(err));
    }
  }

  function toggleSelected(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const allSelected = transactions.length > 0 && transactions.every((t) => selected.has(t.id));

  function toggleAll() {
    setSelected(allSelected ? new Set() : new Set(transactions.map((t) => t.id)));
  }

  /** LNC-7: manda a versao que a lista leu; o que mudou em outra aba volta como conflito. */
  async function handleRecategorize() {
    const items = transactions.filter((t) => selected.has(t.id)).map((t) => ({ id: t.id, version: t.version }));
    if (items.length === 0) return;
    setBulkSubmitting(true);
    setError(null);
    setBulkOutcome(null);
    try {
      const result = await transactionsApi.recategorize(bulkCategory, items);
      remember(bulkCategory);
      setBulkOutcome({
        category: bulkCategory.trim(),
        updated: result.updated.length,
        unchanged: result.unchanged.length,
        conflicts: result.conflicts,
        notFound: result.notFound.length,
        rejected: result.rejected.length,
      });
      // Os que mudaram em outra aba continuam marcados: a lista recarrega com o valor atual e o
      // usuario decide se aplica de novo.
      setSelected(new Set(result.conflicts.map((t) => t.id)));
      setBulkCategory('');
      await loadTransactions();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBulkSubmitting(false);
    }
  }

  const accountName = (id: string) => accounts.find((a) => a.id === id)?.name ?? '—';
  // TRF-8: com o filtro de conta, so os pares que passam por ela.
  const visibleCandidates = filterAccount
    ? candidates.filter((p) => p.expense.accountId === filterAccount || p.income.accountId === filterAccount)
    : candidates;
  // TRF-5: lancamentos e transferencias juntos, os mais recentes primeiro (a ordem da API vale no mesmo dia).
  const rows: Row[] = [
    ...transactions.map((t): Row => ({ kind: 'transaction', date: t.occurredOn, item: t })),
    ...transfers.map((t): Row => ({ kind: 'transfer', date: t.occurredOn, item: t })),
  ].sort((a, b) => b.date.localeCompare(a.date));
  // O cartao do lancamento em edicao aparece mesmo se foi desativado depois.
  const accountCards = cards.filter((c) => c.accountId === accountId && (c.isActive || c.id === editing?.creditCardId));

  const title = (
    <Typography variant="h2" component="h2" sx={{ mb: 2 }}>
      Lançamentos
    </Typography>
  );

  if (loading) {
    return (
      <section>
        {title}
        <Typography>Carregando…</Typography>
      </section>
    );
  }

  return (
    <section>
      {title}

      {accounts.length === 0 ? (
        <Typography color="text.secondary" sx={{ mb: 2 }}>
          Crie uma conta antes de registrar lançamentos.
        </Typography>
      ) : (
        <>
          {editingTransfer && (
            <Notice severity="info" dataCy="tx-transfer-editing" icon={false}>
              <strong>Editando a transferência: {editingTransfer.description ?? 'Transferência'}</strong>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                Se uma das contas mudar, a linha de extrato ligada a ela deixa de valer para esta transferência.
              </Typography>
            </Notice>
          )}
          {editing && (
            <Notice severity="info" dataCy="tx-editing" icon={false}>
              <strong>Editando: {editing.description}</strong>
              {editing.imported && (
                <Typography variant="body2" color="text.secondary" data-cy="tx-imported-notice" sx={{ mt: 0.5 }}>
                  Este lançamento veio de uma importação; desfazer a importação ainda o apaga.
                </Typography>
              )}
              {conflict && (
                <Typography variant="body2" color="warning.main" data-cy="tx-conflict" sx={{ mt: 0.5 }}>
                  Este lançamento mudou enquanto você editava. O formulário mostra agora o que está gravado; refaça a
                  alteração e salve de novo.
                </Typography>
              )}
            </Notice>
          )}
          <RowForm onSubmit={() => void handleSubmit()} dataCy="tx-form">
            <SelectField
              dataCy="tx-account"
              label={isTransfer ? 'De' : 'Conta'}
              value={accountId}
              disabled={editing !== null}
              title={editing ? 'A conta de um lançamento não muda: exclua e lance de novo na outra conta.' : undefined}
              onChange={setAccountId}
              options={accounts.map((a) => ({ value: a.id, label: a.name }))}
            />
            <SelectField
              dataCy="tx-type"
              disabled={editingTransfer !== null}
              label="Tipo"
              value={type}
              onChange={(v) => setType(v as EntryType)}
              options={[
                { value: 'Expense', label: 'Gasto' },
                { value: 'Income', label: 'Receita' },
                // Um lancamento em edicao nao vira transferencia (a transferencia e outra coisa).
                ...(editing ? [] : [{ value: 'Transfer', label: 'Transferência' }]),
              ]}
            />
            {isTransfer && (
              <SelectField dataCy="tx-to-account" label="Para" value={toAccountId} onChange={setToAccountId} required>
                <option value="">{destinations.length === 0 ? 'Nenhuma outra conta ativa nesta moeda' : 'Selecione a conta…'}</option>
                {destinations.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </SelectField>
            )}
            {!isTransfer && (
              <SelectField
                dataCy="tx-payment-method"
                label="Meio"
                value={paymentMethod}
                onChange={setPaymentMethod}
                options={paymentMethods.map((m) => ({ value: m.code, label: m.name }))}
              />
            )}
            {!isTransfer && requiresCard && (
              <SelectField dataCy="tx-card" label="Cartão" value={creditCardId} onChange={setCreditCardId} required>
                <option value="">Selecione o cartão…</option>
                {accountCards.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label} •••• {c.lastFourDigits}
                  </option>
                ))}
              </SelectField>
            )}
            <Field
              dataCy="tx-description"
              label={isTransfer ? 'Descrição (opcional)' : 'Descrição'}
              value={description}
              onChange={setDescription}
              onBlur={() => void suggestCategory()}
              required={!isTransfer}
              slotProps={isTransfer ? { htmlInput: { maxLength: 120 } } : undefined}
            />
            {!isTransfer && (
              <Field
                dataCy="tx-category"
                label="Categoria"
                value={category}
                onChange={(v) => {
                  setCategory(v);
                  setSuggestedFrom(null);
                }}
                required
                helperText={suggestedFrom ? <span data-cy="tx-category-suggested">{suggestedFrom}</span> : undefined}
                slotProps={{
                  htmlInput: {
                    list: 'tx-category-suggestions',
                    autoComplete: 'off',
                    onFocus: () => {
                      categoryTouchedRef.current = true;
                    },
                  },
                }}
              />
            )}
            <CategoryDatalist id="tx-category-suggestions" categories={categories} />
            <Field
              dataCy="tx-amount"
              label="Valor"
              type="number"
              value={amount}
              onChange={setAmount}
              required
              slotProps={{ htmlInput: { step: '0.01' } }}
            />
            {!isTransfer && canSplit && (
              <SelectField
                dataCy="tx-installments"
                label="Parcelas"
                title="O valor é o total da compra; cada parcela cai numa fatura"
                value={String(installments)}
                onChange={(v) => setInstallments(Number(v))}
                options={Array.from({ length: 24 }, (_, i) => i + 1).map((n) => ({
                  value: String(n),
                  label: n === 1 ? 'À vista' : `${n}x`,
                }))}
              />
            )}
            <DateField dataCy="tx-date" label="Data" value={occurredOn} onChange={setOccurredOn} required />
            <Field
              dataCy="tx-notes"
              label="Observações (opcional)"
              value={notes}
              onChange={setNotes}
              slotProps={{ htmlInput: { maxLength: 500 } }}
            />
            <Button data-cy="tx-submit" variant="contained" type="submit" disabled={submitting} sx={{ height: 40 }}>
              {submitting ? 'Salvando…' : editing || editingTransfer ? 'Salvar alteração' : isTransfer ? 'Transferir' : 'Registrar'}
            </Button>
            {(editing || editingTransfer) && (
              <Button data-cy="tx-cancel" variant="outlined" color="inherit" type="button" onClick={cancelEdit} sx={{ height: 40 }}>
                Cancelar
              </Button>
            )}
          </RowForm>
          {budgetImpacts.map((i) => (
            <Notice
              key={`${i.budgetId}-${i.month}`}
              severity={i.healthAfter === 'Exceeded' ? 'error' : 'warning'}
              dataCy="tx-budget-impact"
              data-health={i.healthAfter}
            >
              {budgetImpactText(i)}
            </Notice>
          ))}
          {ruleOffer && (
            <Notice severity="info" dataCy="tx-rule-offer" onClose={() => setRuleOffer(null)}>
              <Typography variant="body2" sx={{ mb: 1 }}>
                Categoria trocada para <strong>{ruleOffer.category}</strong>. Quer que os próximos lançamentos com esta
                descrição já venham assim? Ajuste o trecho se quiser que valha para descrições parecidas.
              </Typography>
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center' }}>
                <Field
                  dataCy="tx-rule-pattern"
                  label="A descrição contém"
                  size="small"
                  value={ruleOffer.pattern}
                  onChange={(pattern) => setRuleOffer({ ...ruleOffer, pattern })}
                  slotProps={{ htmlInput: { maxLength: 60 } }}
                />
                <Button
                  data-cy="tx-rule-create"
                  variant="contained"
                  size="small"
                  disabled={ruleOfferBusy}
                  onClick={() => void createOfferedRule()}
                >
                  criar regra
                </Button>
                <Button size="small" color="inherit" onClick={() => setRuleOffer(null)}>
                  agora não
                </Button>
              </Box>
            </Notice>
          )}
          {ruleOfferMessage && (
            <Notice
              severity={ruleOfferMessage.ok ? 'success' : 'error'}
              dataCy="tx-rule-offer-result"
              onClose={() => setRuleOfferMessage(null)}
            >
              {ruleOfferMessage.text}
            </Notice>
          )}
        </>
      )}

      <SelectField
        dataCy="tx-filter-account"
        label="Filtrar por conta"
        value={filterAccount}
        onChange={setFilterAccount}
        sx={{ minWidth: 220, mb: 2 }}
        options={[{ value: '', label: 'Todas' }, ...accounts.map((a) => ({ value: a.id, label: a.name }))]}
      />

      {error && <Notice severity="error">{error}</Notice>}
      {bulkOutcome && <BulkOutcomeNotice outcome={bulkOutcome} onClose={() => setBulkOutcome(null)} />}
      {selected.size > 0 && (
        <Paper variant="outlined" sx={{ p: 1.5, mb: 2, borderColor: 'primary.main' }}>
          <RowForm onSubmit={() => void handleRecategorize()} dataCy="tx-bulk">
            <Typography component="strong" data-cy="tx-bulk-count" sx={{ fontWeight: 700, alignSelf: 'center' }}>
              {selected.size} {selected.size === 1 ? 'selecionado' : 'selecionados'}
            </Typography>
            <Field
              dataCy="tx-bulk-category"
              label="Nova categoria"
              value={bulkCategory}
              onChange={setBulkCategory}
              required
              slotProps={{
                htmlInput: {
                  list: 'tx-category-suggestions',
                  autoComplete: 'off',
                  maxLength: 60,
                  'aria-label': 'Nova categoria para os selecionados',
                },
              }}
            />
            <Button data-cy="tx-bulk-apply" variant="contained" type="submit" disabled={bulkSubmitting} sx={{ height: 40 }}>
              {bulkSubmitting ? 'Recategorizando…' : 'Recategorizar'}
            </Button>
            <Button
              data-cy="tx-bulk-clear"
              variant="outlined"
              color="inherit"
              type="button"
              onClick={() => setSelected(new Set())}
              sx={{ height: 40 }}
            >
              Limpar seleção
            </Button>
          </RowForm>
        </Paper>
      )}
      {visibleCandidates.length > 0 && (
        <Paper variant="outlined" data-cy="tx-pairs" sx={{ p: 1.5, mb: 2 }}>
          <Typography variant="h3" component="h3" sx={{ mb: 0.5 }}>
            Lançamentos que parecem transferências
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
            Um gasto numa conta e uma receita noutra, com o mesmo valor e até 3 dias de diferença. Convertidos, deixam de
            contar como gasto e receita no Resumo e nos orçamentos.
          </Typography>
          <Box component="ul" sx={{ listStyle: 'none', p: 0, m: 0, display: 'grid', gap: 1 }}>
            {visibleCandidates.map((pair) => (
              <Box
                component="li"
                key={`${pair.expense.id}-${pair.income.id}`}
                data-cy="tx-pair"
                sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center' }}
              >
                <span>
                  <strong>
                    {pair.expense.amount.toLocaleString('pt-BR', { style: 'currency', currency: pair.expense.currency })}
                  </strong>{' '}
                  saiu de <strong>{accountName(pair.expense.accountId)}</strong> em {pair.expense.occurredOn} (
                  {pair.expense.description}) e entrou em <strong>{accountName(pair.income.accountId)}</strong> em{' '}
                  {pair.income.occurredOn} ({pair.income.description})
                </span>
                <Button
                  size="small"
                  variant="outlined"
                  data-cy="tx-pair-convert"
                  disabled={converting !== null}
                  onClick={() => void handleConvert(pair)}
                >
                  {converting === pair.expense.id ? 'Convertendo…' : 'converter em transferência'}
                </Button>
              </Box>
            ))}
          </Box>
        </Paper>
      )}
      {rows.length === 0 ? (
        <Typography color="text.secondary">Nenhum lançamento.</Typography>
      ) : (
        <TableBox>
          <Table data-cy="tx-table" sx={{ minWidth: 860 }}>
            <TableHead>
              <TableRow>
                <TableCell padding="checkbox">
                  <Checkbox
                    size="small"
                    checked={allSelected}
                    indeterminate={selected.size > 0 && !allSelected}
                    onChange={toggleAll}
                    slotProps={{ input: { 'aria-label': 'Selecionar todos', 'data-cy': 'tx-select-all' } as object }}
                  />
                </TableCell>
                <TableCell>Data</TableCell>
                <TableCell>Descrição</TableCell>
                <TableCell>Categoria</TableCell>
                <TableCell>Meio</TableCell>
                <TableCell>Conta</TableCell>
                <TableCell align="right">Valor</TableCell>
                <TableCell />
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((row) =>
                row.kind === 'transfer' ? (
                  <TransferRow
                    key={`transfer-${row.item.id}`}
                    transfer={row.item}
                    accountName={accountName}
                    filterAccount={filterAccount}
                    onRemove={() => void handleRemoveTransfer(row.item.id)}
                    onEdit={() => startEditTransfer(row.item)}
                  />
                ) : (
                  renderTransactionRow(row.item)
                ),
              )}
            </TableBody>
          </Table>
        </TableBox>
      )}
      <DeletedTransactions
        labels={historyLabels}
        refreshKey={listRevision}
        onRestored={() => void loadTransactions().catch((err) => setError(messageOf(err)))}
      />
    </section>
  );

  function renderTransactionRow(t: Transaction) {
    return (
      <Fragment key={t.id}>
      <TableRow data-cy="tx-row" data-type={t.type} selected={selected.has(t.id)} sx={{ verticalAlign: 'top' }}>
        <TableCell padding="checkbox">
          <Checkbox
            size="small"
            checked={selected.has(t.id)}
            onChange={() => toggleSelected(t.id)}
            slotProps={{ input: { 'aria-label': `Selecionar ${t.description}`, 'data-cy': 'tx-select' } as object }}
          />
        </TableCell>
        <TableCell sx={{ whiteSpace: 'nowrap' }}>{t.occurredOn}</TableCell>
        <TableCell>
          {t.description}
          {t.notes && <Sub dataCy="tx-notes-label">{t.notes}</Sub>}
          {t.recurrenceId && (
            <Sub dataCy="tx-recurring-label" title="Lançado a partir de uma recorrência">
              recorrência
            </Sub>
          )}
        </TableCell>
        <TableCell>{t.category}</TableCell>
        <TableCell>{paymentMethods.find((m) => m.code === t.paymentMethod)?.name ?? t.paymentMethod}</TableCell>
        <TableCell>{accountName(t.accountId)}</TableCell>
        <TableCell
          align="right"
          data-cy="tx-value"
          // `positive`/`negative` sao lidas pelos testes (transaction-income).
          className={t.type === 'Income' ? 'positive' : 'negative'}
          sx={{ whiteSpace: 'nowrap', color: t.type === 'Income' ? 'success.main' : 'error.main' }}
        >
          {t.type === 'Income' ? '+' : '−'}
          {t.amount.toLocaleString('pt-BR', { style: 'currency', currency: t.currency })}
          {t.installments > 1 && <Sub dataCy="tx-installments-label">em {t.installments}x</Sub>}
        </TableCell>
        <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
          <TextAction data-cy="tx-edit" onClick={() => startEdit(t)}>
            editar
          </TextAction>
          {onRepeat && !t.recurrenceId && t.installments === 1 && (
            <TextAction data-cy="tx-repeat" title="Criar uma recorrência a partir deste lançamento" onClick={() => onRepeat(t)}>
              repetir
            </TextAction>
          )}
          <TextAction data-cy="tx-history" onClick={() => setHistoryOf(historyOf === t.id ? null : t.id)}>
            {historyOf === t.id ? 'fechar histórico' : 'histórico'}
          </TextAction>
          <TextAction danger onClick={() => void handleRemove(t.id)}>
            excluir
          </TextAction>
        </TableCell>
      </TableRow>
      {historyOf === t.id && (
        <TableRow data-cy="tx-history-panel">
          <TableCell colSpan={8}>
            <HistoryPanel transactionId={t.id} labels={historyLabels} />
          </TableCell>
        </TableRow>
      )}
      </Fragment>
    );
  }
}

/**
 * TRF-5 (ADR-0016, regra 10): a transferencia na lista, marcada e com o valor em cor neutra (nao e gasto nem receita).
 * Filtrada por uma conta, aparece como saida (−) ou entrada (+) dela.
 */
function TransferRow({
  transfer,
  accountName,
  filterAccount,
  onRemove,
  onEdit,
}: {
  transfer: Transfer;
  accountName: (id: string) => string;
  filterAccount: string;
  onRemove: () => void;
  onEdit: () => void;
}) {
  const sign = filterAccount === transfer.fromAccountId ? '−' : filterAccount === transfer.toAccountId ? '+' : '';
  return (
    <TableRow data-cy="tx-transfer-row" data-id={transfer.id} sx={{ verticalAlign: 'top' }}>
      <TableCell padding="checkbox" />
      <TableCell sx={{ whiteSpace: 'nowrap' }}>{transfer.occurredOn}</TableCell>
      <TableCell>
        {transfer.description ?? 'Transferência'}
        {transfer.notes && <Sub dataCy="tx-notes-label">{transfer.notes}</Sub>}
      </TableCell>
      <TableCell sx={{ color: 'text.secondary' }}>—</TableCell>
      <TableCell data-cy="tx-transfer-label">Transferência</TableCell>
      <TableCell data-cy="tx-transfer-accounts">
        {accountName(transfer.fromAccountId)} → {accountName(transfer.toAccountId)}
      </TableCell>
      <TableCell align="right" data-cy="tx-transfer-value" className="transfer" sx={{ whiteSpace: 'nowrap' }}>
        {sign}
        {transfer.amount.toLocaleString('pt-BR', { style: 'currency', currency: transfer.currency })}
      </TableCell>
      <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
        <TextAction data-cy="tx-transfer-edit" onClick={onEdit}>
          editar
        </TextAction>
        <TextAction danger data-cy="tx-transfer-remove" onClick={onRemove}>
          excluir
        </TextAction>
      </TableCell>
    </TableRow>
  );
}

/** Linha menor dentro da célula (observação, recorrência, parcelas). */
function Sub({ children, dataCy, title }: { children: ReactNode; dataCy?: string; title?: string }) {
  return (
    <Box component="span" data-cy={dataCy} title={title} sx={{ display: 'block', fontSize: '0.75rem', color: 'text.secondary' }}>
      {children}
    </Box>
  );
}

interface BulkOutcome {
  category: string;
  updated: number;
  unchanged: number;
  conflicts: Transaction[];
  notFound: number;
  rejected: number;
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

function BulkOutcomeNotice({ outcome, onClose }: { outcome: BulkOutcome; onClose: () => void }) {
  const done = outcome.updated + outcome.unchanged;
  return (
    <Notice
      severity={outcome.conflicts.length > 0 ? 'warning' : 'success'}
      dataCy="tx-bulk-result"
      onClose={onClose}
      slotProps={{ closeButton: { title: 'fechar' } }}
    >
      <div>
        {plural(done, 'lançamento ficou', 'lançamentos ficaram')} em <strong>{outcome.category}</strong>.
      </div>
      {outcome.conflicts.length > 0 && (
        <Box data-cy="tx-bulk-conflicts" sx={{ mt: 1 }}>
          <div>
            {plural(outcome.conflicts.length, 'lançamento mudou', 'lançamentos mudaram')} em outra aba e não{' '}
            {outcome.conflicts.length === 1 ? 'foi alterado' : 'foram alterados'}. A lista mostra o que está gravado
            agora e {outcome.conflicts.length === 1 ? 'ele continua marcado' : 'eles continuam marcados'}:
          </div>
          <Box component="ul" sx={{ my: 0.5, pl: 2.5 }}>
            {outcome.conflicts.map((t) => (
              <li key={t.id} data-cy="tx-bulk-conflict">
                {t.description} — {t.category}
              </li>
            ))}
          </Box>
        </Box>
      )}
      {outcome.notFound > 0 && (
        <Typography variant="body2" color="text.secondary" data-cy="tx-bulk-not-found">
          {plural(outcome.notFound, 'lançamento já tinha sido excluído', 'lançamentos já tinham sido excluídos')}.
        </Typography>
      )}
      {outcome.rejected > 0 && (
        <Typography variant="body2" color="text.secondary" data-cy="tx-bulk-rejected">
          {plural(outcome.rejected, 'lançamento não pôde', 'lançamentos não puderam')} ser recategorizado(s); abra a
          edição para corrigi-lo(s).
        </Typography>
      )}
    </Notice>
  );
}

function messageOf(err: unknown): string {
  return err instanceof ApiError ? err.message : err instanceof Error ? err.message : 'Erro inesperado.';
}

/** TRF-5: os erros da API de transferências com o texto da tela. */
function transferMessageOf(err: unknown): string {
  return err instanceof ApiError && TRANSFER_ERRORS[err.code] ? TRANSFER_ERRORS[err.code] : messageOf(err);
}
