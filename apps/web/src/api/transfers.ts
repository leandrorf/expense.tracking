import { apiFetch } from './client';

/** TRF-2 (ADR-0016): transferência entre duas contas do usuário; nunca é lançamento. */
export interface Transfer {
  id: string;
  fromAccountId: string;
  toAccountId: string;
  amount: number;
  currency: string;
  /** `yyyy-MM-dd`; pode ser futura, como a do lançamento. */
  occurredOn: string;
  description: string | null;
  notes: string | null;
  createdAtUtc: string;
  /** TRF-10: versão lida, que volta na edição (409 se outra aba salvou antes). */
  version: number;
}

interface RegisterTransferInput {
  fromAccountId: string;
  toAccountId: string;
  amount: number;
  occurredOn: string;
  description?: string;
  notes?: string;
}

interface TransferFilters {
  /** Conta de origem ou de destino. */
  accountId?: string;
  from?: string;
  to?: string;
}

export const transfersApi = {
  list: (filters: TransferFilters = {}) => {
    const params = new URLSearchParams();
    if (filters.accountId) params.set('accountId', filters.accountId);
    if (filters.from) params.set('from', filters.from);
    if (filters.to) params.set('to', filters.to);
    const query = params.toString();
    return apiFetch<Transfer[]>(`/api/transactions/transfers${query ? `?${query}` : ''}`);
  },

  create: (input: RegisterTransferInput) =>
    apiFetch<Transfer>('/api/transactions/transfers', { method: 'POST', body: JSON.stringify(input) }),

  remove: (id: string) => apiFetch<void>(`/api/transactions/transfers/${id}`, { method: 'DELETE' }),

  /** TRF-10: a transferência inteira mais a versão lida. */
  update: (id: string, input: RegisterTransferInput & { version: number }) =>
    apiFetch<Transfer>(`/api/transactions/transfers/${id}`, { method: 'PUT', body: JSON.stringify(input) }),

  /** TRF-8: pares gasto + receita que parecem uma transferência registrada como dois lançamentos. */
  candidates: () => apiFetch<TransferCandidate[]>('/api/transactions/transfers/candidates'),

  /** TRF-8: converte o par (com a versão que a tela leu de cada lançamento) numa transferência. */
  fromPair: (pair: TransferCandidate) =>
    apiFetch<Transfer>('/api/transactions/transfers/from-pair', {
      method: 'POST',
      body: JSON.stringify({
        expenseId: pair.expense.id,
        expenseVersion: pair.expense.version,
        incomeId: pair.income.id,
        incomeVersion: pair.income.version,
      }),
    }),
};

/** TRF-8: um lado do par candidato. */
export interface TransferPairSide {
  id: string;
  accountId: string;
  description: string;
  amount: number;
  currency: string;
  occurredOn: string;
  version: number;
}

/** TRF-8: gasto numa conta e receita noutra, mesmo valor e moeda, até 3 dias de diferença. */
export interface TransferCandidate {
  expense: TransferPairSide;
  income: TransferPairSide;
  daysApart: number;
}

/** Mensagens da tela para os erros da API de transferências (ADR-0016, regra 2). */
export const TRANSFER_ERRORS: Record<string, string> = {
  'transfer.same_account': 'Escolha uma conta de destino diferente da de origem.',
  'transfer.account_inactive': 'As duas contas precisam estar ativas.',
  'transfer.currency_mismatch': 'As duas contas precisam ter a mesma moeda.',
  'transfer.amount_invalid': 'Informe um valor de R$ 0,01 a R$ 1 bilhão, com até 2 casas decimais.',
  'transfer.description_too_long': 'A descrição pode ter até 120 caracteres.',
  'transfer.notes_too_long': 'As observações podem ter até 500 caracteres.',
  'transfer.account_not_found': 'Conta não encontrada.',
  'transfer.not_found': 'Esta transferência já tinha sido excluída.',
  'transfer.concurrency_conflict':
    'Esta transferência mudou em outra aba depois que você a abriu. A lista foi recarregada: abra a edição de novo.',
  'transfer.pair_invalid': 'Este par não pode virar transferência (valor, moeda, datas ou contas não batem).',
  'transaction.concurrency_conflict': 'Um dos lançamentos mudou depois que a lista foi lida. A lista foi recarregada.',
  'transaction.not_found': 'Um dos lançamentos já tinha sido excluído. A lista foi recarregada.',
};
