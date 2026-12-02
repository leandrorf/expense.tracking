import { apiFetch } from './client';

export type RuleType = 'Expense' | 'Income';

/** CAT-2 (ADR-0017): "a descrição contém o trecho → categoria", com tipo e conta opcionais. */
export interface CategoryRule {
  id: string;
  pattern: string;
  category: string;
  /** `null` = despesa e receita. */
  type: RuleType | null;
  /** `null` = qualquer conta. */
  accountId: string | null;
  /** PMR-2 (ADR-0024): meio que a linha do extrato de conta recebe; `null` = nenhum. */
  paymentMethod?: string | null;
  createdAtUtc: string;
  updatedAtUtc: string;
}

export interface CategoryRuleInput {
  pattern: string;
  category: string;
  type: RuleType | null;
  accountId: string | null;
  paymentMethod?: string | null;
}

/** CAT-4: categoria sugerida para o lançamento manual; tudo nulo sem sugestão. */
export interface CategorySuggestion {
  category: string | null;
  source: 'rule' | 'history' | null;
  ruleId: string | null;
  rulePattern: string | null;
}

/** CAT-6: um lançamento que a regra mudaria. */
export interface CategoryRuleChange {
  transactionId: string;
  occurredOn: string;
  description: string;
  accountId: string;
  type: RuleType;
  amount: number;
  currentCategory: string;
  newCategory: string;
}

export interface CategoryRulePreview {
  count: number;
  /** Até 10, dos mais recentes aos mais antigos. */
  sample: CategoryRuleChange[];
}

const base = '/api/transactions/category-rules';

export const categoryRulesApi = {
  list: () => apiFetch<CategoryRule[]>(base),

  create: (input: CategoryRuleInput) => apiFetch<CategoryRule>(base, { method: 'POST', body: JSON.stringify(input) }),

  update: (id: string, input: CategoryRuleInput) =>
    apiFetch<CategoryRule>(`${base}/${id}`, { method: 'PUT', body: JSON.stringify(input) }),

  remove: (id: string) => apiFetch<void>(`${base}/${id}`, { method: 'DELETE' }),

  /** CAT-6: quantos lançamentos a regra mudaria, com exemplos. */
  preview: (id: string) => apiFetch<CategoryRulePreview>(`${base}/${id}/preview`, { method: 'POST' }),

  /** CAT-6: aplica a regra aos lançamentos existentes (recalcula na hora). */
  apply: (id: string) => apiFetch<{ updated: number }>(`${base}/${id}/apply`, { method: 'POST' }),

  /** CAT-4: sugestão pela regra vencedora ou, sem regra, pelo histórico da mesma descrição. */
  suggest: (description: string, type: RuleType, accountId: string) => {
    const params = new URLSearchParams({ description, type, accountId });
    return apiFetch<CategorySuggestion>(`/api/transactions/category-suggestion?${params.toString()}`);
  },
};

/** Mensagens da tela para os erros da API de regras (ADR-0017, decisão 1). */
export const CATEGORY_RULE_ERRORS: Record<string, string> = {
  'category_rule.pattern_required': 'Informe o trecho da descrição.',
  'category_rule.pattern_too_short': 'O trecho precisa de pelo menos 2 caracteres.',
  'category_rule.pattern_too_long': 'O trecho pode ter até 60 caracteres.',
  'category_rule.category_required': 'Informe a categoria.',
  'category_rule.category_too_long': 'A categoria pode ter até 60 caracteres.',
  'category_rule.type_invalid': 'Escolha despesa, receita ou os dois.',
  'category_rule.limit_reached': 'Você já tem 200 regras: exclua uma antes de criar outra.',
  'category_rule.duplicate': 'Já existe uma regra com esse trecho, tipo e conta.',
  'category_rule.not_found': 'Esta regra já tinha sido excluída. A lista foi recarregada.',
  'category_rule.account_invalid': 'A conta da regra precisa estar ativa.',
  'category_rule.account_not_found': 'Conta não encontrada.',
  'category_rule.payment_method_invalid': 'Escolha um meio de extrato de conta (cartão de crédito não vale).',
  'category_rule.apply_too_large':
    'A regra mudaria mais de 5.000 lançamentos. Restrinja por tipo ou conta antes de aplicar.',
  'transaction.concurrency_conflict': 'Algum lançamento mudou enquanto a regra era aplicada. Tente de novo.',
};
