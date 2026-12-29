// Alle Tage sind ISO-Strings (YYYY-MM-DD). Gerechnet wird in UTC, damit
// die Zeitumstellung keine Tage verschiebt.
const DAY = 86400000;

export const toMs = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
export const fromMs = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const addDays = (iso: string, n: number) => fromMs(toMs(iso) + n * DAY);
export const diffDays = (a: string, b: string) => Math.round((toMs(b) - toMs(a)) / DAY);
/** 0 = Montag … 6 = Sonntag */
export const weekday = (iso: string) => (new Date(toMs(iso)).getUTCDay() + 6) % 7;
export const monday = (iso: string) => addDays(iso, -weekday(iso));
export const isIsoDate = (s: unknown): s is string =>
  typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && fromMs(toMs(s)) === s;

export function todayIn(tz = 'Europe/Berlin', now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

export const WD_SHORT = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
export const WD_LONG = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const MON_SHORT = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
export const fmtDay = (iso: string) => `${+iso.slice(8, 10)}. ${MON_SHORT[+iso.slice(5, 7) - 1]}`;
export const fmtLong = (iso: string) => `${WD_LONG[weekday(iso)]}, ${+iso.slice(8, 10)}. ${MONTHS[+iso.slice(5, 7) - 1]}`;
export const monthShort = (iso: string) => MON_SHORT[+iso.slice(5, 7) - 1];
