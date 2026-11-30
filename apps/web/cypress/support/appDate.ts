// "Hoje" no fuso do app, nao no do navegador. A SPA (src/appDate.ts) e os servicos (APP_TIME_ZONE) calculam
// datas no fuso do app; as specs tambem, para que o "hoje" esperado seja o mesmo da tela e do servidor em
// qualquer fuso do navegador ou do runner.

const DEFAULT_TIME_ZONE = 'America/Sao_Paulo';

/** Fuso do app: `appTimeZone` do cypress.config.ts (E2E_APP_TIME_ZONE), padrao America/Sao_Paulo. */
export const appTimeZone: string = (Cypress.env('appTimeZone') as string | undefined) || DEFAULT_TIME_ZONE;

function partsInAppTimeZone(now: Date): Record<string, number> {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: appTimeZone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    hourCycle: 'h23',
  });
  return Object.fromEntries(formatter.formatToParts(now).filter((p) => p.type !== 'literal').map((p) => [p.type, Number(p.value)]));
}

/**
 * A data de hoje no fuso do app, como meia-noite local do navegador. Ano, mes e dia (`getFullYear`,
 * `getMonth`, `getDate`) sao os do app, e a aritmetica de calendario das specs (`new Date(y, m + 1, 1)`)
 * continua valendo.
 */
export function appToday(now: Date = new Date()): Date {
  const { year, month, day } = partsInAppTimeZone(now);
  return new Date(year, month - 1, day);
}

/** A hora atual (0 a 23) no fuso do app. */
export function appHour(now: Date = new Date()): number {
  return partsInAppTimeZone(now).hour;
}
