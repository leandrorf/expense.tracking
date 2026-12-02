import { useEffect, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import {
  transactionsApi,
  type DeletedTransaction,
  type TransactionChangeSource,
  type TransactionHistoryEntry,
  type TransactionSnapshot,
} from '../api/transactions';
import { ApiError } from '../api/client';
import { Notice, TableBox } from '../ui';

/** RST-2: mensagens dos erros da restauração. */
const RESTORE_ERRORS: Record<string, string> = {
  'transaction.not_deleted': 'Este lançamento já foi restaurado.',
  'transaction.restore_converted':
    'Este lançamento virou parte de uma transferência. Para tê-lo de volta, exclua a transferência e lance de novo.',
  'account.not_found': 'A conta deste lançamento não existe mais.',
  'card.not_found': 'O cartão deste lançamento não existe mais.',
};

/** Nomes que a tela usa para contas, cartões e meios de pagamento. */
export interface HistoryLabels {
  account: (id: string) => string;
  card: (id: string) => string;
  paymentMethod: (code: string) => string;
}

const FIELD_LABELS: Record<string, string> = {
  description: 'Descrição',
  category: 'Categoria',
  amount: 'Valor',
  occurredOn: 'Data',
  type: 'Tipo',
  paymentMethod: 'Meio',
  creditCardId: 'Cartão',
  installments: 'Parcelas',
  currency: 'Moeda',
  notes: 'Observações',
};

const SOURCE_LABELS: Record<TransactionChangeSource, string> = {
  Manual: 'pela tela',
  Import: 'pela importação',
  Recurrence: 'pela recorrência',
  BulkRecategorize: 'pela recategorização em lote',
  CategoryRule: 'pela regra',
  ImportUndo: 'ao desfazer a importação',
  PairConversion: 'ao converter o par em transferência',
  BeforeHistory: 'antes do histórico',
  CategoryRename: 'ao renomear a categoria',
  Restore: 'ao restaurar',
};

const KIND_LABELS = {
  Created: 'Criado',
  Updated: 'Alterado',
  Deleted: 'Excluído',
} as const;

const dateLabel = (iso: string) => iso.split('-').reverse().join('/');

const when = (utc: string) =>
  new Date(utc).toLocaleString('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'America/Sao_Paulo',
  });

/** O valor de um campo como a tela mostra ("R$ 55,50", "10/11/2026", "Gasto"...). */
function valueLabel(field: string, value: string | null, currency: string, labels: HistoryLabels): string {
  if (value === null || value === '') return '(vazio)';
  switch (field) {
    case 'amount':
      return Number(value).toLocaleString('pt-BR', {
        style: 'currency',
        currency: currency || 'BRL',
      });
    case 'occurredOn':
      return dateLabel(value);
    case 'type':
      return value === 'Income' ? 'Receita' : 'Gasto';
    case 'paymentMethod':
      return labels.paymentMethod(value);
    case 'creditCardId':
      return labels.card(value);
    case 'installments':
      return value === '1' ? 'à vista' : `${value}x`;
    default:
      return value;
  }
}

/** "pela regra UBER", "pela importação", "antes do histórico"... */
function sourceLabel(source: TransactionChangeSource, detail: string | null): string {
  if (source === 'CategoryRule' && detail) return `pela regra "${detail}"`;
  if (source === 'Recurrence' && detail) return `pela recorrência ${detail}`;
  if (source === 'CategoryRename' && detail) return `ao renomear a categoria (${detail})`;
  return SOURCE_LABELS[source] ?? source;
}

function snapshotLine(s: TransactionSnapshot, labels: HistoryLabels): string {
  return [
    s.description,
    s.category,
    valueLabel('amount', String(s.amount), s.currency, labels),
    dateLabel(s.occurredOn),
    labels.paymentMethod(s.paymentMethod),
  ].join(' · ');
}

/**
 * HST-4 (ADR-0019, decisão 6): o histórico de um lançamento, da mudança mais recente para a mais antiga: quando, o
 * quê, por onde e, nas edições, cada campo com o antes e o depois.
 */
export function HistoryPanel({ transactionId, labels }: { transactionId: string; labels: HistoryLabels }) {
  const [entries, setEntries] = useState<TransactionHistoryEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    transactionsApi
      .history(transactionId)
      .then((list) => !cancelled && setEntries(list))
      .catch((err: unknown) => !cancelled && setError(err instanceof Error ? err.message : 'Erro inesperado.'));
    return () => {
      cancelled = true;
    };
  }, [transactionId]);

  if (error) return <Notice severity="error">{error}</Notice>;
  if (!entries) return <Typography color="text.secondary">Carregando o histórico…</Typography>;

  return (
    <Box component="ol" data-cy="tx-history-list" sx={{ m: 0, pl: 2.5 }}>
      {entries.map((e) => (
        <Box
          component="li"
          key={`${e.kind}-${e.version}-${e.changedAtUtc}`}
          data-cy="tx-history-entry"
          data-kind={e.kind}
          data-source={e.source}
          sx={{ mb: 1 }}
        >
          <Typography variant="body2">
            <strong>{KIND_LABELS[e.kind]}</strong> em {when(e.changedAtUtc)}, {sourceLabel(e.source, e.sourceDetail)}
            {e.source === 'BeforeHistory' && e.kind === 'Updated' && ' (sem as observações)'}
          </Typography>
          {e.kind === 'Updated' ? (
            <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
              {e.changes.map((c) => (
                <li key={c.field} data-cy="tx-history-change" data-field={c.field}>
                  <Typography variant="body2" component="span">
                    {FIELD_LABELS[c.field] ?? c.field}: {valueLabel(c.field, c.before, e.snapshot.currency, labels)} →{' '}
                    {valueLabel(c.field, c.after, e.snapshot.currency, labels)}
                  </Typography>
                </li>
              ))}
            </Box>
          ) : (
            <Typography variant="body2" color="text.secondary">
              {snapshotLine(e.snapshot, labels)}
            </Typography>
          )}
        </Box>
      ))}
    </Box>
  );
}

/**
 * HST-6 (ADR-0019, decisão 7): os excluídos dos últimos 90 dias, com o motivo e o histórico. RST-2 (ADR-0023): cada um
 * pode ser restaurado.
 */
export function DeletedTransactions({
  labels,
  refreshKey,
  onRestored,
}: {
  labels: HistoryLabels;
  refreshKey: number;
  onRestored?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<DeletedTransaction[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [historyOf, setHistoryOf] = useState<string | null>(null);
  const [restoring, setRestoring] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  async function restore(d: DeletedTransaction) {
    setRestoring(d.transactionId);
    setNotice(null);
    try {
      await transactionsApi.restore(d.transactionId);
      setItems((current) => current?.filter((i) => i.transactionId !== d.transactionId) ?? null);
      setNotice({ ok: true, text: `"${d.snapshot.description}" voltou para a lista de lançamentos.` });
      onRestored?.();
    } catch (err) {
      setNotice({
        ok: false,
        text: err instanceof ApiError ? (RESTORE_ERRORS[err.code] ?? err.message) : err instanceof Error ? err.message : 'Erro inesperado.',
      });
    } finally {
      setRestoring(null);
    }
  }

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setError(null);
    transactionsApi
      .deleted()
      .then((list) => !cancelled && setItems(list))
      .catch((err: unknown) => !cancelled && setError(err instanceof Error ? err.message : 'Erro inesperado.'));
    return () => {
      cancelled = true;
    };
  }, [open, refreshKey]);

  return (
    <Box sx={{ mt: 2 }}>
      <Button data-cy="tx-deleted-toggle" color="inherit" variant="outlined" size="small" onClick={() => setOpen(!open)}>
        {open ? 'esconder excluídos' : 'ver excluídos (90 dias)'}
      </Button>
      {open && (
        <Box data-cy="tx-deleted" sx={{ mt: 1.5 }}>
          {error && <Notice severity="error">{error}</Notice>}
          {notice && (
            <Notice severity={notice.ok ? 'success' : 'error'} dataCy="tx-restore-result" onClose={() => setNotice(null)}>
              {notice.text}
            </Notice>
          )}
          {items === null && !error && <Typography color="text.secondary">Carregando…</Typography>}
          {items?.length === 0 && (
            <Typography color="text.secondary" data-cy="tx-deleted-empty">
              Nenhum lançamento excluído nos últimos 90 dias.
            </Typography>
          )}
          {items && items.length > 0 && (
            <TableBox>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Excluído em</TableCell>
                    <TableCell>Lançamento</TableCell>
                    <TableCell>Conta</TableCell>
                    <TableCell>Como</TableCell>
                    <TableCell />
                  </TableRow>
                </TableHead>
                <TableBody>
                  {items.map((d) => (
                    <DeletedRow
                      key={d.transactionId}
                      item={d}
                      labels={labels}
                      showHistory={historyOf === d.transactionId}
                      onToggleHistory={() => setHistoryOf(historyOf === d.transactionId ? null : d.transactionId)}
                      restoring={restoring === d.transactionId}
                      onRestore={() => void restore(d)}
                    />
                  ))}
                </TableBody>
              </Table>
            </TableBox>
          )}
        </Box>
      )}
    </Box>
  );
}

function DeletedRow({
  item: d,
  labels,
  showHistory,
  onToggleHistory,
  restoring,
  onRestore,
}: {
  item: DeletedTransaction;
  labels: HistoryLabels;
  showHistory: boolean;
  onToggleHistory: () => void;
  restoring: boolean;
  onRestore: () => void;
}) {
  return (
    <>
      <TableRow data-cy="tx-deleted-row" data-source={d.source}>
        <TableCell sx={{ whiteSpace: 'nowrap' }}>{when(d.deletedAtUtc)}</TableCell>
        <TableCell>{snapshotLine(d.snapshot, labels)}</TableCell>
        <TableCell>{labels.account(d.snapshot.accountId)}</TableCell>
        <TableCell>{sourceLabel(d.source, d.sourceDetail)}</TableCell>
        <TableCell align="right">
          <Button size="small" data-cy="tx-deleted-restore" disabled={restoring} onClick={onRestore}>
            {restoring ? 'restaurando…' : 'restaurar'}
          </Button>
          <Button size="small" data-cy="tx-deleted-history" onClick={onToggleHistory}>
            {showHistory ? 'fechar' : 'histórico'}
          </Button>
        </TableCell>
      </TableRow>
      {showHistory && (
        <TableRow>
          <TableCell colSpan={5}>
            <HistoryPanel transactionId={d.transactionId} labels={labels} />
          </TableCell>
        </TableRow>
      )}
    </>
  );
}
