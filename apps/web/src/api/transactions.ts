import { apiFetch } from './client';
import type { Transaction } from './types';

interface CreateTransactionInput {
  accountId: string;
  type: 'Expense' | 'Income';
  paymentMethod: string;
  creditCardId?: string;
  description: string;
  category: string;
  amount: number;
  currency?: string;
  occurredOn: string;
  notes?: string;
  /** INV-5: 1 a 24, só no cartão de crédito. */
  installments?: number;
}

interface TransactionFilters {
  accountId?: string;
  category?: string;
  from?: string;
  to?: string;
}

/** INV-6: pagamento de fatura; nunca vira lançamento. */
interface RegisterCardPaymentInput {
  creditCardId: string;
  /** Mês de vencimento da fatura paga, `yyyy-MM`. */
  invoiceDueMonth: string;
  accountId: string;
  amount: number;
  paidOn: string;
}

interface CardPayment extends RegisterCardPaymentInput {
  id: string;
  currency: string;
  createdAtUtc: string;
}

export const cardPaymentsApi = {
  register: (input: RegisterCardPaymentInput) =>
    apiFetch<CardPayment>('/api/transactions/card-payments', { method: 'POST', body: JSON.stringify(input) }),

  remove: (id: string) => apiFetch<void>(`/api/transactions/card-payments/${id}`, { method: 'DELETE' }),
};

export const transactionsApi = {
  list: (filters: TransactionFilters = {}) => {
    const params = new URLSearchParams();
    if (filters.accountId) params.set('accountId', filters.accountId);
    if (filters.category) params.set('category', filters.category);
    if (filters.from) params.set('from', filters.from);
    if (filters.to) params.set('to', filters.to);
    const query = params.toString();
    return apiFetch<Transaction[]>(`/api/transactions${query ? `?${query}` : ''}`);
  },

  create: (input: CreateTransactionInput) =>
    apiFetch<Transaction>('/api/transactions', { method: 'POST', body: JSON.stringify(input) }),

  get: (id: string) => apiFetch<Transaction>(`/api/transactions/${id}`),

  /** HST-3 (ADR-0019): o histórico do lançamento (inclusive excluído), da mudança mais recente para a mais antiga. */
  history: (id: string) => apiFetch<TransactionHistoryEntry[]>(`/api/transactions/${id}/history`),

  /** RST-2 (ADR-0023): traz de volta um lançamento excluído, com o mesmo id. */
  restore: (id: string) => apiFetch<Transaction>(`/api/transactions/${id}/restore`, { method: 'POST' }),

  /** HST-6: os excluídos dos últimos `days` dias (padrão 90). */
  deleted: (days?: number) =>
    apiFetch<DeletedTransaction[]>(`/api/transactions/deleted${days ? `?days=${days}` : ''}`),

  /** LNC-5 (ADR-0007): o lançamento inteiro mais a versão lida; 409 se outra aba salvou antes. */
  update: (id: string, input: CreateTransactionInput & { version: number }) =>
    apiFetch<Transaction>(`/api/transactions/${id}`, { method: 'PUT', body: JSON.stringify(input) }),

  remove: (id: string) => apiFetch<void>(`/api/transactions/${id}`, { method: 'DELETE' }),

  /** LNC-7: troca a categoria dos selecionados, cada um com a versão que a lista leu. */
  recategorize: (category: string, items: { id: string; version: number }[]) =>
    apiFetch<RecategorizeResult>('/api/transactions/recategorize', {
      method: 'POST',
      body: JSON.stringify({ category, items }),
    }),
};

/** LNC-7: o que aconteceu com cada lançamento do lote. */
interface RecategorizeResult {
  updated: Transaction[];
  /** Já estavam na categoria escolhida. */
  unchanged: Transaction[];
  /** Mudaram em outra aba depois da leitura: vêm como estão gravados, sem sobrescrever. */
  conflicts: Transaction[];
  /** Não existem mais (excluídos em outra aba). */
  notFound: string[];
  /** A regra de hoje recusa o lançamento (dado antigo). */
  rejected: { id: string; code: string }[];
}

export type TransactionChangeSource =
  | 'Manual'
  | 'Import'
  | 'Recurrence'
  | 'BulkRecategorize'
  | 'CategoryRule'
  | 'ImportUndo'
  | 'PairConversion'
  | 'BeforeHistory'
  | 'CategoryRename'
  | 'Restore';

/** HST-2: o lançamento como a entrada do histórico o guardou. */
export interface TransactionSnapshot {
  accountId: string;
  type: 'Expense' | 'Income';
  paymentMethod: string;
  creditCardId: string | null;
  description: string;
  category: string;
  amount: number;
  currency: string;
  occurredOn: string;
  /** Nulo nas entradas reconstruídas do outbox (antes do histórico). */
  notes: string | null;
  installments: number;
}

/** HST-3: uma entrada do histórico; `changes` só na edição, com os valores em texto invariante. */
export interface TransactionHistoryEntry {
  version: number;
  kind: 'Created' | 'Updated' | 'Deleted';
  source: TransactionChangeSource;
  sourceDetail: string | null;
  changedAtUtc: string;
  changes: { field: string; before: string | null; after: string | null }[];
  snapshot: TransactionSnapshot;
}

/** HST-6: um lançamento excluído, com o último retrato e o motivo. */
export interface DeletedTransaction {
  transactionId: string;
  deletedAtUtc: string;
  source: TransactionChangeSource;
  sourceDetail: string | null;
  version: number;
  snapshot: TransactionSnapshot;
}
