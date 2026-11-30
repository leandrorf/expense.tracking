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
};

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
};
