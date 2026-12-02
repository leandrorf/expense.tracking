import { useEffect, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { accountsApi } from '../api/accounts';
import {
  CATEGORY_RULE_ERRORS,
  categoryRulesApi,
  type CategoryRule,
  type CategoryRuleInput,
  type CategoryRulePreview,
  type RuleType,
} from '../api/categoryRules';
import { ApiError } from '../api/client';
import type { Account, PaymentMethod } from '../api/types';
import { Field, Notice, SelectField, TableBox, TextAction } from '../ui';
import { CategoryDatalist, useCategorySuggestions } from './useCategorySuggestions';
import { CategoriesInUse } from './CategoriesInUse';

const FORM_SX = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: 1,
  alignItems: 'flex-start',
  mb: 2,
  '& > .MuiTextField-root': { flex: '1 1 150px' },
} as const;

const TYPE_LABEL: Record<RuleType, string> = { Expense: 'Despesa', Income: 'Receita' };

const money = (value: number) => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** `2026-11-02` → `02/11/2026`. */
const dateLabel = (iso: string) => iso.split('-').reverse().join('/');

function messageOf(err: unknown): string {
  if (err instanceof ApiError) return CATEGORY_RULE_ERRORS[err.code] ?? err.message;
  return err instanceof Error ? err.message : 'Erro inesperado.';
}

const EMPTY: CategoryRuleInput = { pattern: '', category: '', type: null, accountId: null, paymentMethod: null };

/**
 * CAT-5 (ADR-0017, decisão 8): regras de categorização. "A descrição contém o trecho → categoria", com tipo e conta
 * opcionais; a mais específica (trecho mais longo) vence. CAT-6: aplicar uma regra aos lançamentos existentes, com
 * prévia.
 */
export function CategoriesView() {
  const [rules, setRules] = useState<CategoryRule[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  // PMR-2: meios de extrato de conta (sem cartão de crédito) para a regra.
  const [methods, setMethods] = useState<PaymentMethod[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const { categories, remember } = useCategorySuggestions();

  const [form, setForm] = useState<CategoryRuleInput>(EMPTY);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setLoadError(null);
    try {
      setRules(await categoryRulesApi.list());
    } catch (err) {
      setLoadError(messageOf(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    accountsApi
      .list()
      .then(setAccounts)
      .catch(() => setAccounts([]));
    accountsApi
      .paymentMethods()
      .then((list) => setMethods(list.filter((m) => m.code !== 'CreditCard')))
      .catch(() => setMethods([]));
  }, []);

  const methodName = (code: string | null | undefined) => (code ? (methods.find((m) => m.code === code)?.name ?? code) : '—');

  const accountName = (id: string | null) => (id ? (accounts.find((a) => a.id === id)?.name ?? 'conta removida') : 'Todas');
  // Na edição, a conta atual continua na lista mesmo se foi desativada depois.
  const accountOptions = accounts.filter((a) => a.isActive || a.id === form.accountId);

  function startEdit(rule: CategoryRule) {
    setEditingId(rule.id);
    setForm({
      pattern: rule.pattern,
      category: rule.category,
      type: rule.type,
      accountId: rule.accountId,
      paymentMethod: rule.paymentMethod ?? null,
    });
    setFormError(null);
    setNotice(null);
  }

  function cancelEdit() {
    setEditingId(null);
    setForm(EMPTY);
    setFormError(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFormError(null);
    setNotice(null);
    try {
      if (editingId) {
        const updated = await categoryRulesApi.update(editingId, form);
        setRules((current) => current.map((r) => (r.id === updated.id ? updated : r)));
        setNotice(`Regra "${updated.pattern}" salva. Ela vale para as próximas importações e lançamentos.`);
      } else {
        const created = await categoryRulesApi.create(form);
        setRules((current) => [...current, created]);
        setNotice(
          `Regra "${created.pattern}" criada. Ela vale para as próximas importações e lançamentos; para os que já existem, use "aplicar aos existentes".`,
        );
      }
      remember(form.category);
      setEditingId(null);
      setForm(EMPTY);
    } catch (err) {
      setFormError(messageOf(err));
      if (err instanceof ApiError && err.code === 'category_rule.not_found') void load();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(rule: CategoryRule) {
    setNotice(null);
    try {
      await categoryRulesApi.remove(rule.id);
      setRules((current) => current.filter((r) => r.id !== rule.id));
      if (editingId === rule.id) cancelEdit();
      setNotice(`Regra "${rule.pattern}" excluída. Os lançamentos já categorizados por ela ficam como estão.`);
    } catch (err) {
      setLoadError(messageOf(err));
      void load();
    }
  }

  const sorted = [...rules].sort((a, b) => a.pattern.localeCompare(b.pattern, 'pt-BR', { sensitivity: 'base' }));

  return (
    <section>
      <Typography variant="h2" component="h2" sx={{ mb: 1 }}>
        Categorias
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        Regras de categorização: quando a descrição contém o trecho, o lançamento recebe a categoria. Valem na
        importação e no lançamento manual (com a categoria vazia). Maiúsculas, acentos e espaços repetidos não importam;
        se mais de uma regra casar, vence a de trecho mais longo.
      </Typography>

      <Box
        component="form"
        onSubmit={handleSubmit}
        data-cy="rule-form"
        aria-label={editingId ? 'Editar regra' : 'Nova regra'}
        sx={FORM_SX}
      >
        <Field
          dataCy="rule-pattern"
          label="A descrição contém"
          value={form.pattern}
          onChange={(pattern) => setForm({ ...form, pattern })}
          required
          slotProps={{ htmlInput: { maxLength: 60, autoComplete: 'off' } }}
        />
        <Field
          dataCy="rule-category"
          label="Categoria"
          value={form.category}
          onChange={(category) => setForm({ ...form, category })}
          required
          slotProps={{ htmlInput: { list: 'rule-category-suggestions', autoComplete: 'off', maxLength: 60 } }}
        />
        <CategoryDatalist id="rule-category-suggestions" categories={categories} />
        <SelectField
          dataCy="rule-type"
          label="Tipo"
          value={form.type ?? ''}
          onChange={(v) => setForm({ ...form, type: (v || null) as RuleType | null })}
          options={[
            { value: '', label: 'Despesa e receita' },
            { value: 'Expense', label: 'Só despesa' },
            { value: 'Income', label: 'Só receita' },
          ]}
        />
        <SelectField
          dataCy="rule-account"
          label="Conta"
          value={form.accountId ?? ''}
          onChange={(v) => setForm({ ...form, accountId: v || null })}
          options={[{ value: '', label: 'Todas as contas' }, ...accountOptions.map((a) => ({ value: a.id, label: a.name }))]}
        />
        <SelectField
          dataCy="rule-payment-method"
          label="Meio no extrato"
          title="Na importação de extrato de conta, a linha também recebe este meio de pagamento"
          value={form.paymentMethod ?? ''}
          onChange={(v) => setForm({ ...form, paymentMethod: v || null })}
          options={[{ value: '', label: 'Não mudar' }, ...methods.map((m) => ({ value: m.code, label: m.name }))]}
        />
        <Button data-cy="rule-submit" variant="contained" type="submit" disabled={submitting} sx={{ height: 40 }}>
          {submitting ? 'Salvando…' : editingId ? 'Salvar regra' : 'Adicionar regra'}
        </Button>
        {editingId && (
          <Button data-cy="rule-cancel" color="inherit" onClick={cancelEdit} sx={{ height: 40 }}>
            cancelar
          </Button>
        )}
      </Box>
      {formError && (
        <Notice severity="error" role="alert" dataCy="rule-form-error">
          {formError}
        </Notice>
      )}
      {notice && (
        <Notice severity="success" dataCy="rule-notice" onClose={() => setNotice(null)}>
          {notice}
        </Notice>
      )}
      {loadError && (
        <Notice severity="error" role="alert" dataCy="rules-error">
          {loadError}
        </Notice>
      )}

      {loading ? (
        <Typography color="text.secondary">Carregando…</Typography>
      ) : sorted.length === 0 ? (
        <Typography color="text.secondary" data-cy="rules-empty">
          Nenhuma regra ainda. Exemplo: "UBER" → Transporte.
        </Typography>
      ) : (
        <TableBox>
          <Table size="small" data-cy="rules-table">
            <TableHead>
              <TableRow>
                <TableCell>A descrição contém</TableCell>
                <TableCell>Tipo</TableCell>
                <TableCell>Conta</TableCell>
                <TableCell>Meio</TableCell>
                <TableCell>Categoria</TableCell>
                <TableCell align="right">Ações</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {sorted.map((rule) => (
                <RuleRow
                  key={rule.id}
                  rule={rule}
                  accountName={accountName(rule.accountId)}
                  methodName={methodName(rule.paymentMethod)}
                  accountLabel={accountName}
                  onEdit={() => startEdit(rule)}
                  onDelete={() => void handleDelete(rule)}
                  onApplied={(count) =>
                    setNotice(
                      count === 0
                        ? `Nenhum lançamento mudou com a regra "${rule.pattern}".`
                        : `${count} ${count === 1 ? 'lançamento recategorizado' : 'lançamentos recategorizados'} pela regra "${rule.pattern}". Orçamentos e Resumo se ajustam em instantes.`,
                    )
                  }
                />
              ))}
            </TableBody>
          </Table>
        </TableBox>
      )}

      <CategoriesInUse />
    </section>
  );
}

function RuleRow({
  rule,
  accountName,
  methodName,
  accountLabel,
  onEdit,
  onDelete,
  onApplied,
}: {
  rule: CategoryRule;
  accountName: string;
  methodName: string;
  accountLabel: (id: string | null) => string;
  onEdit: () => void;
  onDelete: () => void;
  onApplied: (count: number) => void;
}) {
  const [preview, setPreview] = useState<CategoryRulePreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function openPreview() {
    setBusy(true);
    setError(null);
    try {
      setPreview(await categoryRulesApi.preview(rule.id));
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  async function apply() {
    setBusy(true);
    setError(null);
    try {
      const { updated } = await categoryRulesApi.apply(rule.id);
      setPreview(null);
      onApplied(updated);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <TableRow data-cy="rule-row" data-pattern={rule.pattern}>
        <TableCell data-cy="rule-row-pattern" sx={{ fontFamily: 'monospace' }}>
          {rule.pattern}
        </TableCell>
        <TableCell>{rule.type ? TYPE_LABEL[rule.type] : 'Os dois'}</TableCell>
        <TableCell>{accountName}</TableCell>
        <TableCell data-cy="rule-row-method">{methodName}</TableCell>
        <TableCell data-cy="rule-row-category">{rule.category}</TableCell>
        <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
          <TextAction data-cy="rule-preview" disabled={busy} onClick={() => void openPreview()}>
            aplicar aos existentes
          </TextAction>
          <TextAction data-cy="rule-edit" onClick={onEdit}>
            editar
          </TextAction>
          <TextAction data-cy="rule-delete" danger onClick={onDelete}>
            excluir
          </TextAction>
        </TableCell>
      </TableRow>
      {(preview || error) && (
        <TableRow data-cy="rule-preview-panel">
          <TableCell colSpan={6}>
            {error && (
              <Notice severity="error" role="alert" dataCy="rule-preview-error">
                {error}
              </Notice>
            )}
            {preview && preview.count === 0 && (
              <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                <Typography data-cy="rule-preview-count" data-count={0}>
                  Nenhum lançamento existente mudaria com esta regra.
                </Typography>
                <TextAction onClick={() => setPreview(null)}>fechar</TextAction>
              </Stack>
            )}
            {preview && preview.count > 0 && (
              <>
                <Typography data-cy="rule-preview-count" data-count={preview.count} sx={{ mb: 1 }}>
                  {preview.count} {preview.count === 1 ? 'lançamento passaria' : 'lançamentos passariam'} para{' '}
                  <strong>{rule.category}</strong>
                  {preview.count > preview.sample.length ? ` (os ${preview.sample.length} mais recentes abaixo)` : ''}:
                </Typography>
                <Box component="ul" sx={{ m: 0, mb: 1, pl: 3 }} data-cy="rule-preview-sample">
                  {preview.sample.map((c) => (
                    <li key={c.transactionId}>
                      {dateLabel(c.occurredOn)} · {c.description} · {accountLabel(c.accountId)} · {money(c.amount)} ·{' '}
                      {c.currentCategory} → {c.newCategory}
                    </li>
                  ))}
                </Box>
                <Stack direction="row" spacing={1}>
                  <Button data-cy="rule-apply" variant="contained" disabled={busy} onClick={() => void apply()}>
                    {busy ? 'Aplicando…' : `Recategorizar ${preview.count}`}
                  </Button>
                  <Button color="inherit" onClick={() => setPreview(null)}>
                    cancelar
                  </Button>
                </Stack>
              </>
            )}
          </TableCell>
        </TableRow>
      )}
    </>
  );
}
