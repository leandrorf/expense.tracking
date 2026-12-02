import { createCodeChallengeS256, createCodeVerifier, createState } from './pkce';

// Cliente OAuth2 (Authorization Code + PKCE) implementado sem bibliotecas de terceiros.

interface AuthConfig {
  authority: string;
  clientId: string;
  redirectUri: string;
  postLogoutRedirectUri: string;
  scope: string;
}

const authConfig: AuthConfig = {
  authority: import.meta.env.VITE_IDENTITY_AUTHORITY ?? 'http://localhost:5080',
  clientId: import.meta.env.VITE_CLIENT_ID ?? 'expense-tracking-spa',
  redirectUri: import.meta.env.VITE_REDIRECT_URI ?? 'http://localhost:5173/callback',
  // Precisa ser um dos PostLogoutRedirectUris cadastrados do cliente no provedor.
  postLogoutRedirectUri: import.meta.env.VITE_POST_LOGOUT_REDIRECT_URI ?? `${window.location.origin}/`,
  scope: import.meta.env.VITE_SCOPE ?? 'openid profile expenses.read expenses.write offline_access',
};

/**
 * MFA-7 (ADR-0022): a tela de seguranca da conta, no provedor (ligar e desligar a verificacao em duas etapas). Abre fora
 * do app: a sessao do provedor e outra, e a tela nao volta para ca sozinha.
 */
export const accountSecurityUrl = () => `${authConfig.authority}/account/security`;

interface TokenSet {
  accessToken: string;
  refreshToken?: string;
  idToken?: string;
  expiresAt: number; // epoch ms
  scope: string;
}

interface TokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  scope: string;
  refresh_token?: string | null;
  id_token?: string | null;
}

const TOKENS_KEY = 'expense.tokens';
const PKCE_KEY = 'expense.pkce';

export function getTokens(): TokenSet | null {
  try {
    const raw = sessionStorage.getItem(TOKENS_KEY);
    return raw ? (JSON.parse(raw) as TokenSet) : null;
  } catch {
    return null;
  }
}

export function isAuthenticated(): boolean {
  return getTokens() !== null;
}

function clearTokens(): void {
  sessionStorage.removeItem(TOKENS_KEY);
}

function store(response: TokenResponse): void {
  const tokens: TokenSet = {
    accessToken: response.access_token,
    refreshToken: response.refresh_token ?? undefined,
    // O refresh nao devolve id_token novo: fica o do login, que serve de id_token_hint no logout.
    idToken: response.id_token ?? getTokens()?.idToken,
    expiresAt: Date.now() + response.expires_in * 1000,
    scope: response.scope,
  };
  sessionStorage.setItem(TOKENS_KEY, JSON.stringify(tokens));
}

async function postToken(body: URLSearchParams): Promise<Response> {
  return fetch(`${authConfig.authority}/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
}

/** Passo 1: redireciona o navegador ao endpoint de autorizacao com PKCE. */
export async function beginLogin(): Promise<void> {
  const codeVerifier = createCodeVerifier();
  const state = createState();
  const codeChallenge = await createCodeChallengeS256(codeVerifier);

  sessionStorage.setItem(PKCE_KEY, JSON.stringify({ codeVerifier, state }));

  const params = new URLSearchParams({
    response_type: 'code',
    client_id: authConfig.clientId,
    redirect_uri: authConfig.redirectUri,
    scope: authConfig.scope,
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
  });

  window.location.assign(`${authConfig.authority}/oauth/authorize?${params.toString()}`);
}

/** Passo 2: no /callback, valida o state e troca o code por tokens. */
export async function completeLogin(): Promise<void> {
  const url = new URL(window.location.href);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const error = url.searchParams.get('error');

  if (error) {
    throw new Error(`Autorizacao negada: ${error}`);
  }

  const rawPkce = sessionStorage.getItem(PKCE_KEY);
  if (!code || !rawPkce) {
    throw new Error('Callback invalido: faltam code ou dados do PKCE.');
  }

  const { codeVerifier, state: expectedState } = JSON.parse(rawPkce) as {
    codeVerifier: string;
    state: string;
  };

  if (state !== expectedState) {
    throw new Error('State invalido (possivel CSRF).');
  }

  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: authConfig.redirectUri,
    client_id: authConfig.clientId,
    code_verifier: codeVerifier,
  });

  const response = await postToken(body);
  if (!response.ok) {
    throw new Error('Falha ao trocar o authorization code por tokens.');
  }

  store((await response.json()) as TokenResponse);
  sessionStorage.removeItem(PKCE_KEY);
}

let refreshing: Promise<boolean> | null = null;

/**
 * Renova o access token usando o refresh token (com rotacao no servidor).
 *
 * O provedor gira o refresh token a cada uso e trata o reuso de um token ja girado como roubo, revogando a
 * cadeia. Por isso varias chamadas que tomam 401 ao mesmo tempo dividem UMA renovacao em andamento, e quem
 * tomou 401 com um access token que ja foi trocado so repete a chamada, sem renovar de novo.
 *
 * @param usedAccessToken o access token que recebeu o 401.
 */
export function refresh(usedAccessToken?: string): Promise<boolean> {
  const current = getTokens();
  if (usedAccessToken && current && current.accessToken !== usedAccessToken) {
    return Promise.resolve(true);
  }

  refreshing ??= renew().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

async function renew(): Promise<boolean> {
  const tokens = getTokens();
  if (!tokens?.refreshToken) {
    return false;
  }

  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: tokens.refreshToken,
    client_id: authConfig.clientId,
  });

  let response: Response;
  try {
    response = await postToken(body);
  } catch {
    // Rede fora: o refresh token continua valido, entao nao derruba a sessao.
    return false;
  }

  if (!response.ok) {
    clearTokens();
    return false;
  }

  store((await response.json()) as TokenResponse);
  return true;
}

export interface UserInfo {
  sub: string | null;
  client_id: string | null;
  scope: string | null;
}

/**
 * Chama o userinfo do provedor (OIDC, /oauth/userinfo), renovando o token se necessario. IDP-11: o
 * lrf.auth.api devolve so dados da pessoa (sub); o client_id e os escopos vem do proprio token guardado.
 */
export async function getUserInfo(): Promise<UserInfo> {
  let usedAccessToken = '';
  const request = async (): Promise<Response> => {
    const tokens = getTokens();
    if (!tokens) {
      throw new Error('Nao autenticado.');
    }
    usedAccessToken = tokens.accessToken;
    return fetch(`${authConfig.authority}/oauth/userinfo`, {
      headers: { Authorization: `Bearer ${tokens.accessToken}` },
    });
  };

  let response = await request();
  if (response.status === 401 && (await refresh(usedAccessToken))) {
    response = await request();
  }

  if (!response.ok) {
    throw new Error('Falha ao obter userinfo.');
  }

  const claims = (await response.json()) as { sub?: string | null };
  return {
    sub: claims.sub ?? null,
    client_id: authConfig.clientId,
    scope: getTokens()?.scope ?? null,
  };
}

/**
 * Sai de verdade: revoga o refresh token no provedor (RFC 7009), limpa os tokens locais e passa pelo logout
 * OIDC (end_session), que fecha a sessao do provedor e volta para a SPA. Sem isso, o proximo "Entrar" abriria
 * a sessao de novo sem pedir senha, e o refresh token continuaria valendo.
 */
export async function logout(): Promise<void> {
  const tokens = getTokens();
  clearTokens();

  if (tokens?.refreshToken) {
    try {
      await fetch(`${authConfig.authority}/oauth/revoke`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          token: tokens.refreshToken,
          token_type_hint: 'refresh_token',
          client_id: authConfig.clientId,
        }),
      });
    } catch {
      // Melhor esforco: o end_session abaixo fecha a sessao do provedor mesmo assim.
    }
  }

  const params = new URLSearchParams({
    client_id: authConfig.clientId,
    post_logout_redirect_uri: authConfig.postLogoutRedirectUri,
  });
  if (tokens?.idToken) {
    params.set('id_token_hint', tokens.idToken);
  }

  window.location.assign(`${authConfig.authority}/oauth/logout?${params.toString()}`);
}
