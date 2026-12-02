import { Fragment, useEffect, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import {
  CATEGORY_RENAME_ERRORS,
  categoriesApi,
  type CategoryInUse,
  type ReportingRenameSummary,
  type TransactionsRenameSummary,
} from '../api/categories';
import { ApiError } from '../api/client';
import { Field, Notice, TableBox, TextAction } from '../ui';
import { CategoryDatalist } from './useCategorySuggestions';

function messageOf(err: unknown): string {
  if (err instanceof ApiError) return CATEGORY_RENAME_ERRORS[err.code] ?? err.message;
  return err instanceof Error ? err.message : 'Erro inesperado.';
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** CTG-4: a prévia dos dois serviços em frases. */
function summaryLines(t: TransactionsRenameSummary, r: ReportingRenameSummary): string[] {
  const lines = [
    plural(t.transactions, 'lançamento muda', 'lançamentos mudam'),
    plural(t.recurrences, 'recorrência muda', 'recorrências mudam'),
    plural(t.rules, 'regra passa a dar a categoria nova', 'regras passam a dar a categoria nova'),
    plural(r.budgetsRenamed, 'orçamento passa para a categoria nova', 'orçamentos passam para a categoria nova'),
  ];
  if (r.budgetsClosed > 0)
    lines.push(
      `${plural(r.budgetsClosed, 'orçamento é encerrado', 'orçamentos são encerrados')} a partir deste mês: a categoria nova já tem orçamento no mesmo escopo`,
    );
  if (r.budgetsKept > 0) lines.push(plural(r.budgetsKept, 'orçamento encerrado fica como está', 'orçamentos encerrados ficam como estão'));
  if (t.ledgerAccounts > 0) lines.push(plural(t.ledgerAccounts, 'conta contábil passa para a nova', 'contas contábeis passam para a nova'));
  if (t.ledgerAccountsDropped > 0)
    lines.push(`${plural(t.ledgerAccountsDropped, 'conta contábil da antiga sai', 'contas contábeis da antiga saem')}: vale a da categoria nova`);
  if (r.taxMappingsRenamed > 0) lines.push('a associação do IR passa para a categoria nova');
  if (r.taxMappingsDropped > 0) lines.push('a associação do IR da antiga sai: vale a da categoria nova');
  return lines;
}

const MODE_LABELS = { Rename: 'Renomear', Merge: 'Juntar com uma categoria que já existe', Respell: 'Corrigir a grafia' } as const;

/**
 * CTG-4 (ADR-0021, decisão 6): as categorias em uso, com "renomear / juntar". A prévia vem dos dois serviços; o rename
 * chama o transactions e depois o reporting (os dois idempotentes: se o segundo falhar, "tentar de novo" refaz).
 */
export function CategoriesInUse() {
  const [items, setItems] = useState<CategoryInUse[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [to, setTo] = useState('');
  const [preview, setPreview] = useState<{ t: TransactionsRenameSummary; r: ReportingRenameSummary } | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [pendingReporting, setPendingReporting] = useState<{ from: string; to: string } | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function load() {
    try {
      setItems(await categoriesApi.inUse());
    } catch (err) {
      setError(messageOf(err));
    }
  }

  useEffect(() => {
    void load();
  }, []);

  function start(category: string) {
    setOpen(open === category ? null : category);
    setTo('');
    setPreview(null);
    setFormError(null);
    setDone(null);
  }

  async function showPreview(from: string) {
    setBusy(true);
    setFormError(null);
    try {
      const [t, r] = await Promise.all([categoriesApi.previewTransactions(from, to), categoriesApi.previewReporting(from, to)]);
      setPreview({ t, r });
    } catch (err) {
      setFormError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  async function renameReporting(from: string, target: string) {
    try {
      await categoriesApi.renameReporting(from, target);
      setPendingReporting(null);
      setDone(`"${from}" agora é "${target}". O Resumo e os orçamentos se ajustam em instantes.`);
      setOpen(null);
      await load();
    } catch {
      setPendingReporting({ from, to: target });
    }
  }

  async function confirm(from: string) {
    setBusy(true);
    setFormError(null);
    try {
      await categoriesApi.renameTransactions(from, to);
      await renameReporting(from, to);
    } catch (err) {
      setFormError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  const names = (items ?? []).map((c) => c.category);

  return (
    <Box sx={{ mt: 4 }}>
      <Typography variant="h3" component="h3" sx={{ mb: 1 }}>
        Categorias em uso
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        Renomear troca a categoria em lançamentos, recorrências, regras, orçamentos, plano de contas e associações do IR.
        Com o nome de uma categoria que já existe, as duas viram uma.
      </Typography>
      {error && <Notice severity="error">{error}</Notice>}
      {done && (
        <Notice severity="success" dataCy="cat-rename-done" onClose={() => setDone(null)}>
          {done}
        </Notice>
      )}
      {pendingReporting && (
        <Notice severity="warning" dataCy="cat-rename-pending">
          Os lançamentos já foram renomeados, mas falta atualizar orçamentos e associações do IR.{' '}
          <Button size="small" data-cy="cat-rename-retry" onClick={() => void renameReporting(pendingReporting.from, pendingReporting.to)}>
            tentar de novo
          </Button>
        </Notice>
      )}
      <CategoryDatalist id="cat-rename-suggestions" categories={names} />
      {items === null ? (
        <Typography color="text.secondary">Carregando…</Typography>
      ) : items.length === 0 ? (
        <Typography color="text.secondary">Nenhuma categoria em uso ainda.</Typography>
      ) : (
        <TableBox>
          <Table size="small" data-cy="cat-in-use">
            <TableHead>
              <TableRow>
                <TableCell>Categoria</TableCell>
                <TableCell align="right">Lançamentos</TableCell>
                <TableCell align="right">Orçamentos</TableCell>
                <TableCell />
              </TableRow>
            </TableHead>
            <TableBody>
              {items.map((c) => (
                <Fragment key={c.category}>
                  <TableRow data-cy="cat-in-use-row" data-category={c.category}>
                    <TableCell>{c.category}</TableCell>
                    <TableCell align="right">{c.transactions}</TableCell>
                    <TableCell align="right">{c.budgets}</TableCell>
                    <TableCell align="right">
                      <TextAction data-cy="cat-rename-open" onClick={() => start(c.category)}>
                        {open === c.category ? 'fechar' : 'renomear / juntar'}
                      </TextAction>
                    </TableCell>
                  </TableRow>
                  {open === c.category && (
                    <TableRow data-cy="cat-rename-panel">
                      <TableCell colSpan={4}>
                        <Box
                          component="form"
                          onSubmit={(e) => {
                            e.preventDefault();
                            void showPreview(c.category);
                          }}
                          sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'flex-start' }}
                        >
                          <Field
                            dataCy="cat-rename-to"
                            label={`Novo nome de "${c.category}"`}
                            value={to}
                            onChange={(v) => {
                              setTo(v);
                              setPreview(null);
                            }}
                            required
                            slotProps={{ htmlInput: { list: 'cat-rename-suggestions', autoComplete: 'off', maxLength: 60 } }}
                          />
                          <Button data-cy="cat-rename-preview" type="submit" variant="outlined" disabled={busy} sx={{ height: 40 }}>
                            ver o que muda
                          </Button>
                        </Box>
                        {formError && (
                          <Notice severity="error" role="alert" dataCy="cat-rename-error" sx={{ mt: 1 }}>
                            {formError}
                          </Notice>
                        )}
                        {preview && (
                          <Box data-cy="cat-rename-summary" data-mode={preview.t.mode} sx={{ mt: 1 }}>
                            <Typography>
                              <strong>{MODE_LABELS[preview.t.mode]}</strong>: "{preview.t.from}" → "{preview.t.to}"
                            </Typography>
                            <Box component="ul" sx={{ my: 0.5, pl: 3 }}>
                              {summaryLines(preview.t, preview.r).map((line) => (
                                <li key={line}>{line}</li>
                              ))}
                            </Box>
                            <Button data-cy="cat-rename-confirm" variant="contained" disabled={busy} onClick={() => void confirm(c.category)}>
                              {busy ? 'Renomeando…' : 'Confirmar'}
                            </Button>
                          </Box>
                        )}
                      </TableCell>
                    </TableRow>
                  )}
                </Fragment>
              ))}
            </TableBody>
          </Table>
        </TableBox>
      )}
    </Box>
  );
}
