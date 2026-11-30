// "Hoje" e "mes atual" no fuso do app, nao no do navegador. Os servicos usam o mesmo fuso (APP_TIME_ZONE,
// padrao America/Sao_Paulo) para validar datas: com o relogio do navegador, quem estivesse em outro fuso (ou
// um navegador em UTC das 21h a meia-noite de Brasilia) mandaria o dia seguinte e teria a data recusada como
// futura.

const DEFAULT_TIME_ZONE = 'America/Sao_Paulo';

export const appTimeZone: string = import.meta.env.VITE_APP_TIME_ZONE || DEFAULT_TIME_ZONE;

const formatter = createFormatter(appTimeZone);

function createFormatter(timeZone: string): Intl.DateTimeFormat {
  const options: Intl.DateTimeFormatOptions = { year: 'numeric', month: '2-digit', day: '2-digit' };
  try {
    return new Intl.DateTimeFormat('en-CA', { ...options, timeZone });
  } catch {
    // Fuso invalido na configuracao: cai no padrao, em vez de quebrar a tela.
    return new Intl.DateTimeFormat('en-CA', { ...options, timeZone: DEFAULT_TIME_ZONE });
  }
}

/** Data de `now` no fuso do app, `yyyy-MM-dd`. */
export function todayIso(now: Date = new Date()): string {
  const parts = Object.fromEntries(formatter.formatToParts(now).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/** Mes de `now` no fuso do app, `yyyy-MM` (o formato do `<input type="month">`). */
export function currentMonth(now: Date = new Date()): string {
  return todayIso(now).slice(0, 7);
}

/** Ano de `now` no fuso do app, `yyyy`. */
export function currentYear(now: Date = new Date()): string {
  return todayIso(now).slice(0, 4);
}

/** Soma `delta` meses a um `yyyy-MM` (aritmetica de calendario, sem fuso). */
export function shiftMonth(month: string, delta: number): string {
  const [year, m] = month.split('-').map(Number);
  const index = year * 12 + (m - 1) + delta;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}
