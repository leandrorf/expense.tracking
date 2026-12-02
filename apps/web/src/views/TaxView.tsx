import { useCallback, useEffect, useState, type ReactNode } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { ApiError } from '../api/client';
import {
  KIND_LABELS,
  TAX_ERRORS,
  taxApi,
  type TaxItemKind,
  type TaxMapping,
  type TaxMappingInput,
  type TaxPaymentCode,
  type TaxReport,
} from '../api/tax';
import { Field, Notice, SelectField, TableBox, TextAction } from '../ui';
import { todayIso } from '../appDate';

const money = (value: number, currency = 'BRL') => value.toLocaleString('pt-BR', { style: 'currency', currency });

const dateLabel = (iso: string) => iso.split('-').reverse().join('/');

/** CPF ou CNPJ com pontuação. */
function taxIdLabel(digits: string | null): string {
  if (!digits) return '';
  if (digits.length === 14) return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`;
  if (digits.length === 11) return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
  return digits;
}

function messageOf(err: unknown): string {
  if (err instanceof ApiError) return TAX_ERRORS[err.code] ?? err.message;
  return err instanceof Error ? err.message : 'Erro inesperado.';
}

const EXPENSE_KINDS: TaxItemKind[] = ['Payment', 'Ignore'];
const INCOME_KINDS: TaxItemKind[] = ['TaxableIncome', 'ExemptIncome', 'ExclusiveIncome', 'Ignore'];

function Title({ children }: { children: ReactNode }) {
  return (
    <Typography variant="h3" component="h3" sx={{ mt: 3, mb: 1 }}>
      {children}
    </Typography>
  );
}

/**
 * IRF-5 (ADR-0020, decisão 7): relatório de apoio para a declaração do IR (PF) do ano-base: associações de categoria,
 * prévia por seção e o ZIP de CSVs.
 */
export function TaxView() {
  const currentYear = Number(todayIso().slice(0, 4));
  // A declaração é do ano anterior: ele vem escolhido.
  const [year, setYear] = useState(currentYear - 1);
  const [report, setReport] = useState<TaxReport | null>(null);
  const [mappings, setMappings] = useState<TaxMapping[]>([]);
  const [codes, setCodes] = useState<TaxPaymentCode[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  // Associação aberta: a de uma categoria sem associação (nova) ou uma existente (edição).
  const [editing, setEditing] = useState<{ id: string | null; isIncome: boolean; input: TaxMappingInput } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [r, m] = await Promise.all([taxApi.report(year), taxApi.mappings()]);
      setReport(r);
      setMappings(m);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setLoading(false);
    }
  }, [year]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    taxApi
      .catalog()
      .then(setCodes)
      .catch(() => setCodes([]));
  }, []);

  function openNew(category: string, isIncome: boolean, kind: TaxItemKind | null, code: string | null) {
    setFormError(null);
    setEditing({
      id: null,
      isIncome,
      input: { category, kind: kind ?? (isIncome ? 'TaxableIncome' : 'Payment'), code: kind === 'Payment' || (!kind && !isIncome) ? code ?? codes[0]?.code ?? null : null, partyName: null, partyTaxId: null },
    });
  }

  function openEdit(m: TaxMapping) {
    setFormError(null);
    setEditing({
      id: m.id,
      isIncome: m.kind !== 'Payment' && m.kind !== 'Ignore',
      input: { category: m.category, kind: m.kind, code: m.code, partyName: m.partyName, partyTaxId: m.partyTaxId },
    });
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setFormError(null);
    const input = { ...editing.input, code: editing.input.kind === 'Payment' ? editing.input.code : null };
    try {
      if (editing.id) await taxApi.updateMapping(editing.id, input);
      else await taxApi.createMapping(input);
      setEditing(null);
      await load();
    } catch (err) {
      setFormError(messageOf(err));
    }
  }

  async function remove(m: TaxMapping) {
    try {
      await taxApi.removeMapping(m.id);
      await load();
    } catch (err) {
      setError(messageOf(err));
    }
  }

  async function download() {
    setDownloading(true);
    setError(null);
    try {
      const blob = await taxApi.download(year);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `imposto-de-renda-${year}.zip`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setDownloading(false);
    }
  }

  const years = Array.from({ length: 5 }, (_, i) => currentYear - i);
  const form = editing && (
    <Box
      component="form"
      onSubmit={save}
      data-cy="tax-mapping-form"
      aria-label={`Associar ${editing.input.category}`}
      sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'flex-start', my: 1 }}
    >
      <Typography sx={{ alignSelf: 'center', mr: 1 }}>
        <strong>{editing.input.category}</strong>
      </Typography>
      <SelectField
        dataCy="tax-mapping-kind"
        label="Na declaração"
        value={editing.input.kind}
        onChange={(v) => setEditing({ ...editing, input: { ...editing.input, kind: v as TaxItemKind, code: v === 'Payment' ? editing.input.code ?? codes[0]?.code ?? null : null } })}
        options={(editing.isIncome ? INCOME_KINDS : EXPENSE_KINDS).map((k) => ({ value: k, label: KIND_LABELS[k] }))}
        sx={{ minWidth: 220 }}
      />
      {editing.input.kind === 'Payment' && (
        <SelectField
          dataCy="tax-mapping-code"
          label="Código"
          value={editing.input.code ?? ''}
          onChange={(v) => setEditing({ ...editing, input: { ...editing.input, code: v } })}
          options={codes.map((c) => ({ value: c.code, label: `${c.code} - ${c.label}` }))}
          sx={{ minWidth: 260 }}
        />
      )}
      {editing.input.kind !== 'Ignore' && (
        <>
          <Field
            dataCy="tax-mapping-party-name"
            label={editing.isIncome ? 'Fonte pagadora (opcional)' : 'Beneficiário (opcional)'}
            value={editing.input.partyName ?? ''}
            onChange={(v) => setEditing({ ...editing, input: { ...editing.input, partyName: v || null } })}
            slotProps={{ htmlInput: { maxLength: 120 } }}
          />
          <Field
            dataCy="tax-mapping-party-tax-id"
            label="CPF/CNPJ (opcional)"
            value={editing.input.partyTaxId ?? ''}
            onChange={(v) => setEditing({ ...editing, input: { ...editing.input, partyTaxId: v || null } })}
            slotProps={{ htmlInput: { maxLength: 18, inputMode: 'numeric' } }}
          />
        </>
      )}
      <Button data-cy="tax-mapping-save" variant="contained" type="submit" sx={{ height: 40 }}>
        Salvar
      </Button>
      <Button color="inherit" onClick={() => setEditing(null)} sx={{ height: 40 }}>
        cancelar
      </Button>
      {formError && (
        <Notice severity="error" role="alert" dataCy="tax-mapping-error" sx={{ width: '100%' }}>
          {formError}
        </Notice>
      )}
    </Box>
  );

  return (
    <section>
      <Typography variant="h2" component="h2" sx={{ mb: 1 }}>
        Imposto de renda
      </Typography>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center', mb: 2 }}>
        <SelectField
          dataCy="tax-year"
          label="Ano-base"
          value={String(year)}
          onChange={(v) => setYear(Number(v))}
          options={years.map((y) => ({ value: String(y), label: String(y) }))}
          sx={{ width: 140 }}
        />
        <Button data-cy="tax-refresh" color="inherit" variant="outlined" onClick={() => void load()} disabled={loading}>
          atualizar
        </Button>
        <Button data-cy="tax-download" variant="contained" onClick={() => void download()} disabled={downloading || !report}>
          {downloading ? 'Gerando…' : 'Baixar arquivo (ZIP)'}
        </Button>
      </Box>
      {report && (
        <Notice severity="info" dataCy="tax-notice">
          {report.notice}
        </Notice>
      )}
      {error && (
        <Notice severity="error" role="alert" dataCy="tax-error">
          {error}
        </Notice>
      )}
      {loading && !report && <Typography color="text.secondary">Carregando…</Typography>}
      {editing && !editing.id && !mappings.some((m) => m.category === editing.input.category) && form}

      {report && (
        <>
          <Title>Sem associação</Title>
          {report.unmapped.length === 0 ? (
            <Typography color="text.secondary" data-cy="tax-unmapped-empty">
              Todas as categorias PF com movimento no ano estão associadas.
            </Typography>
          ) : (
            <TableBox>
              <Table size="small" data-cy="tax-unmapped">
                <TableHead>
                  <TableRow>
                    <TableCell>Categoria</TableCell>
                    <TableCell>Tipo</TableCell>
                    <TableCell align="right">Total</TableCell>
                    <TableCell>Sugestão</TableCell>
                    <TableCell />
                  </TableRow>
                </TableHead>
                <TableBody>
                  {report.unmapped.map((u) => (
                    <TableRow key={`${u.category}-${u.isIncome}-${u.currency}`} data-cy="tax-unmapped-row" data-category={u.category}>
                      <TableCell>{u.category}</TableCell>
                      <TableCell>{u.isIncome ? 'Receita' : 'Despesa'}</TableCell>
                      <TableCell align="right">{money(u.total, u.currency)}</TableCell>
                      <TableCell data-cy="tax-unmapped-suggestion">
                        {u.suggestedCode ? `${u.suggestedCode} - ${u.suggestedCodeLabel}` : u.suggestedKind ? KIND_LABELS[u.suggestedKind] : ''}
                      </TableCell>
                      <TableCell align="right">
                        <TextAction data-cy="tax-unmapped-associate" onClick={() => openNew(u.category, u.isIncome, u.suggestedKind, u.suggestedCode)}>
                          associar
                        </TextAction>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableBox>
          )}

          <Title>Pagamentos efetuados</Title>
          {report.payments.length === 0 ? (
            <Typography color="text.secondary">Nenhum gasto PF associado a um código no ano.</Typography>
          ) : (
            <TableBox>
              <Table size="small" data-cy="tax-payments">
                <TableHead>
                  <TableRow>
                    <TableCell>Código</TableCell>
                    <TableCell>Beneficiário</TableCell>
                    <TableCell>Categorias</TableCell>
                    <TableCell align="right">Total</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {report.payments.map((p) => (
                    <TableRow key={`${p.code}-${p.partyTaxId}-${p.partyName}-${p.currency}`} data-cy="tax-payment-row" data-code={p.code}>
                      <TableCell>
                        {p.code} - {p.label}
                      </TableCell>
                      <TableCell>
                        {p.partyName ?? '—'} {taxIdLabel(p.partyTaxId)}
                      </TableCell>
                      <TableCell>{p.categories.join(', ')}</TableCell>
                      <TableCell align="right" data-cy="tax-payment-total">
                        {money(p.total, p.currency)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableBox>
          )}

          <Title>Rendimentos</Title>
          {report.incomes.length === 0 ? (
            <Typography color="text.secondary">Nenhuma receita PF associada no ano.</Typography>
          ) : (
            <TableBox>
              <Table size="small" data-cy="tax-incomes">
                <TableBody>
                  {report.incomes.map((i) => (
                    <TableRow key={`${i.kind}-${i.category}-${i.currency}`} data-cy="tax-income-row">
                      <TableCell>{KIND_LABELS[i.kind]}</TableCell>
                      <TableCell>{i.category}</TableCell>
                      <TableCell>
                        {i.partyName ?? '—'} {taxIdLabel(i.partyTaxId)}
                      </TableCell>
                      <TableCell align="right">{money(i.total, i.currency)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableBox>
          )}

          <Title>Retiradas da empresa (PJ → PF)</Title>
          {report.withdrawals.length === 0 ? (
            <Typography color="text.secondary">Nenhuma transferência de conta PJ para conta PF no ano.</Typography>
          ) : (
            <>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                Divida entre pró-labore (tributável) e lucros (isento) pelo informe de rendimentos da empresa.
              </Typography>
              <TableBox>
                <Table size="small" data-cy="tax-withdrawals">
                  <TableBody>
                    {report.withdrawals.map((w) => (
                      <TableRow key={w.accountId} data-cy="tax-withdrawal-row">
                        <TableCell>{w.accountName}</TableCell>
                        <TableCell>{taxIdLabel(w.taxId)}</TableCell>
                        <TableCell align="right">{money(w.total, w.currency)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableBox>
            </>
          )}

          <Title>Bens e direitos (contas PF)</Title>
          <TableBox>
            <Table size="small" data-cy="tax-assets">
              <TableHead>
                <TableRow>
                  <TableCell>Conta (grupo 06, código 01)</TableCell>
                  <TableCell align="right">Saldo em {dateLabel(report.previousYearEnd)}</TableCell>
                  <TableCell align="right">Saldo em {dateLabel(report.yearEnd)}</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {report.assets.map((a) => (
                  <TableRow key={a.accountId} data-cy="tax-asset-row" data-account={a.accountName}>
                    <TableCell>{a.accountName}</TableCell>
                    <TableCell align="right">
                      {a.balancePreviousYearEnd !== null ? money(a.balancePreviousYearEnd, a.currency) : a.hasInformedBalance ? 'saldo informado depois' : 'sem saldo informado'}
                    </TableCell>
                    <TableCell align="right">
                      {a.balanceYearEnd !== null ? money(a.balanceYearEnd, a.currency) : a.hasInformedBalance ? 'saldo informado depois' : 'sem saldo informado'}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableBox>

          <Title>Associações</Title>
          {editing?.id && form}
          {mappings.length === 0 ? (
            <Typography color="text.secondary">Nenhuma associação ainda: use "associar" nas categorias acima.</Typography>
          ) : (
            <TableBox>
              <Table size="small" data-cy="tax-mappings">
                <TableBody>
                  {mappings.map((m) => (
                    <TableRow key={m.id} data-cy="tax-mapping-row" data-category={m.category}>
                      <TableCell>{m.category}</TableCell>
                      <TableCell>
                        {KIND_LABELS[m.kind]}
                        {m.code ? ` ${m.code} - ${m.codeLabel}` : ''}
                      </TableCell>
                      <TableCell>
                        {m.partyName ?? ''} {taxIdLabel(m.partyTaxId)}
                      </TableCell>
                      <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                        <TextAction data-cy="tax-mapping-edit" onClick={() => openEdit(m)}>
                          editar
                        </TextAction>
                        <TextAction data-cy="tax-mapping-delete" danger onClick={() => void remove(m)}>
                          excluir
                        </TextAction>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableBox>
          )}
        </>
      )}
    </section>
  );
}
