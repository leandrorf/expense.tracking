import { apiFetch } from './client';

/** CTG-4: uma categoria em uso (grafia mais usada), com as contagens. */
export interface CategoryInUse {
  category: string;
  transactions: number;
  budgets: number;
}

/** CTG-2: o que o rename muda no transactions. */
export interface TransactionsRenameSummary {
  from: string;
  to: string;
  /** `Rename` (a nova não existe), `Merge` (junta com uma existente) ou `Respell` (só a grafia). */
  mode: 'Rename' | 'Merge' | 'Respell';
  transactions: number;
  recurrences: number;
  rules: number;
  ledgerAccounts: number;
  ledgerAccountsDropped: number;
}

/** CTG-3: o que o rename muda no reporting. */
export interface ReportingRenameSummary {
  from: string;
  to: string;
  budgetsRenamed: number;
  budgetsClosed: number;
  budgetsKept: number;
  taxMappingsRenamed: number;
  taxMappingsDropped: number;
}

const body = (from: string, to: string) => JSON.stringify({ from, to });

export const categoriesApi = {
  inUse: () => apiFetch<CategoryInUse[]>('/api/reports/categories'),

  previewTransactions: (from: string, to: string) =>
    apiFetch<TransactionsRenameSummary>('/api/transactions/categories/rename/preview', { method: 'POST', body: body(from, to) }),
  renameTransactions: (from: string, to: string) =>
    apiFetch<TransactionsRenameSummary>('/api/transactions/categories/rename', { method: 'POST', body: body(from, to) }),

  previewReporting: (from: string, to: string) =>
    apiFetch<ReportingRenameSummary>('/api/reports/categories/rename/preview', { method: 'POST', body: body(from, to) }),
  renameReporting: (from: string, to: string) =>
    apiFetch<ReportingRenameSummary>('/api/reports/categories/rename', { method: 'POST', body: body(from, to) }),
};

/** Mensagens da tela para os erros do rename (ADR-0021). */
export const CATEGORY_RENAME_ERRORS: Record<string, string> = {
  'category_rename.from_required': 'Escolha a categoria a renomear.',
  'category_rename.same': 'A categoria nova é igual à atual.',
  'category_rename.to_invalid': 'Informe a categoria nova, com até 60 caracteres.',
  'category_rename.too_large': 'A categoria tem mais de 5.000 lançamentos: recategorize em partes.',
  'category_rename.conflict': 'Algum lançamento mudou enquanto a categoria era renomeada. Tente de novo.',
  'transaction.category_required': 'Informe a categoria nova.',
  'transaction.category_too_long': 'A categoria pode ter até 60 caracteres.',
};
