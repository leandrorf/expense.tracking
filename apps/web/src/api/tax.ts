import { apiDownload, apiFetch } from './client';

/** IRF-2 (ADR-0020, decisão 3): o que uma categoria PF é na declaração. */
export type TaxItemKind = 'Payment' | 'TaxableIncome' | 'ExemptIncome' | 'ExclusiveIncome' | 'Ignore';

export interface TaxPaymentCode {
  code: string;
  label: string;
}

export interface TaxMapping {
  id: string;
  category: string;
  kind: TaxItemKind;
  code: string | null;
  codeLabel: string | null;
  partyName: string | null;
  /** CPF (11) ou CNPJ (14), só dígitos. */
  partyTaxId: string | null;
}

export interface TaxMappingInput {
  category: string;
  kind: TaxItemKind;
  code: string | null;
  partyName: string | null;
  partyTaxId: string | null;
}

export interface TaxIncome {
  kind: TaxItemKind;
  category: string;
  partyName: string | null;
  partyTaxId: string | null;
  currency: string;
  total: number;
  count: number;
}

export interface TaxPayment {
  code: string;
  label: string;
  partyName: string | null;
  partyTaxId: string | null;
  categories: string[];
  currency: string;
  total: number;
  count: number;
}

export interface TaxWithdrawal {
  accountId: string;
  accountName: string;
  taxId: string | null;
  currency: string;
  total: number;
  count: number;
}

export interface TaxAsset {
  accountId: string;
  accountName: string;
  currency: string;
  isActive: boolean;
  balancePreviousYearEnd: number | null;
  balanceYearEnd: number | null;
  hasInformedBalance: boolean;
}

export interface TaxUnmapped {
  category: string;
  isIncome: boolean;
  currency: string;
  total: number;
  count: number;
  suggestedKind: TaxItemKind | null;
  suggestedCode: string | null;
  suggestedCodeLabel: string | null;
}

/** IRF-3: o relatório de apoio do ano-base. */
export interface TaxReport {
  year: number;
  previousYearEnd: string;
  /** 31/12 do ano, ou hoje se o ano ainda não acabou. */
  yearEnd: string;
  notice: string;
  incomes: TaxIncome[];
  payments: TaxPayment[];
  paymentDetails: unknown[];
  withdrawals: TaxWithdrawal[];
  assets: TaxAsset[];
  unmapped: TaxUnmapped[];
}

const base = '/api/reports/tax';

export const taxApi = {
  catalog: () => apiFetch<TaxPaymentCode[]>(`${base}/catalog`),
  mappings: () => apiFetch<TaxMapping[]>(`${base}/mappings`),
  createMapping: (input: TaxMappingInput) =>
    apiFetch<TaxMapping>(`${base}/mappings`, { method: 'POST', body: JSON.stringify(input) }),
  updateMapping: (id: string, input: TaxMappingInput) =>
    apiFetch<TaxMapping>(`${base}/mappings/${id}`, { method: 'PUT', body: JSON.stringify(input) }),
  removeMapping: (id: string) => apiFetch<void>(`${base}/mappings/${id}`, { method: 'DELETE' }),
  report: (year: number) => apiFetch<TaxReport>(`${base}/annual?year=${year}`),
  /** IRF-4: o ZIP de CSVs do ano. */
  download: (year: number) => apiDownload(`${base}/annual/export?year=${year}`),
};

/** Mensagens da tela para os erros da API (ADR-0020). */
export const TAX_ERRORS: Record<string, string> = {
  'tax_mapping.category_invalid': 'Informe a categoria (até 60 caracteres).',
  'tax_mapping.kind_invalid': 'Escolha o que a categoria é na declaração.',
  'tax_mapping.code_invalid': 'Pagamento precisa de um código da lista.',
  'tax_mapping.party_invalid': 'O nome pode ter até 120 caracteres.',
  'tax_mapping.tax_id_invalid': 'Informe um CPF (11 dígitos) ou CNPJ (14 dígitos).',
  'tax_mapping.duplicate': 'Essa categoria já tem uma associação.',
  'tax_mapping.limit_reached': 'Você já tem o máximo de associações.',
  'tax_mapping.not_found': 'Esta associação já tinha sido excluída.',
  'tax.year_invalid': 'Escolha um ano de 2000 até o atual.',
};

export const KIND_LABELS: Record<TaxItemKind, string> = {
  Payment: 'Pagamento efetuado',
  TaxableIncome: 'Rendimento tributável',
  ExemptIncome: 'Rendimento isento',
  ExclusiveIncome: 'Rendimento de tributação exclusiva',
  Ignore: 'Não declarar',
};
