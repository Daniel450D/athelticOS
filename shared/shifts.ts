import { addDays, isIsoDate, WD_SHORT, weekday } from './dates.ts';
import { isIntensive } from './rebalance.ts';
import type { Session, Shift } from './types.ts';

/** Was ein Arbeitstag zulässt */
export interface WorkDay {
  /** Intervalle und harte Einheiten möglich */
  hard: boolean;
  /** Längste sinnvolle Einheit in Minuten */
  cap: number;
  /** Passende Tageszeit, als Satz für die Anzeige */
  hint: string;
}
const FREE: WorkDay = { hard: true, cap: Infinity, hint: '' };
const min = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
const clock = (m: number) => `${Math.floor(m / 60)}${m % 60 ? `:${String(m % 60).padStart(2, '0')}` : ''} Uhr`;
/** Dienst in Minuten ab Mitternacht des Tages; über Mitternacht hinaus größer als 1440 */
export const span = (s: Shift | undefined): [number, number] | null =>
  s?.start && s.end ? [min(s.start), min(s.end) + (min(s.end) <= min(s.start) ? 1440 : 0)] : null;
const isNight = (s: [number, number]) => s[1] > 1440 + 180;

export type Roster = Map<string, Shift>;
export const roster = (l: Shift[]): Roster => new Map(l.map((s) => [s.date, s]));

/** Gilt für jede Schichtform, weil nur Beginn und Ende zählen. Tage ohne Eintrag sind frei planbar. */
export function workDay(r: Roster, date: string): WorkDay {
  const prev = span(r.get(addDays(date, -1))); const now = span(r.get(date));
  if (now && isNight(now)) return { hard: false, cap: 45, hint: `Am besten am Nachmittag, vor dem Dienst um ${clock(now[0])}` };
  if (prev && isNight(prev)) return now ? { hard: false, cap: 30, hint: 'Nur locker, die Nacht steckt noch in den Beinen' }
    : { hard: false, cap: 45, hint: 'Erst ausschlafen, dann locker am Nachmittag' };
  if (!now) return FREE;
  const length = now[1] - now[0];
  const long = length >= 600;
  // Weniger als elf Stunden zwischen zwei Diensten
  const short = !!prev && now[0] + 1440 - prev[1] < 660;
  const hint = now[0] >= 660 ? `Am besten am Vormittag, bis etwa ${clock(now[0] - 90)}` : `Nach dem Dienst, ab etwa ${clock(Math.min(now[1] + 60, 1380))}`;
  // Ein kurzer Termin auf der Arbeit lässt den Tag offen.
  if (length <= 180) return { hard: !short, cap: Infinity, hint };
  return { hard: !long && !short, cap: long ? 40 : 90, hint };
}
/** Fällt eine Uhrzeit in den Dienst? */
export const working = (r: Roster, date: string, time: string, minutes: number): boolean => {
  const a = min(time); const s = span(r.get(date)); const y = span(r.get(addDays(date, -1)));
  return (!!s && a < s[1] && a + minutes > s[0]) || (!!y && a < y[1] - 1440);
};
export const suits = (w: WorkDay, s: Pick<Session, 'slot' | 'intensity' | 'minutes'>) =>
  s.minutes <= w.cap && (w.hard || !isIntensive(s) || (s.intensity <= 2 && s.minutes <= w.cap));

// ---------- Foto vom Dienstplan ----------
/** Ein abgelesener Tag. `text` ist der Eintrag vom Plan, ohne Zeiten gilt der Tag als frei. */
export interface ReadDay extends Shift { text: string }
export interface RosterReading { row: string; ambiguous: boolean; days: ReadDay[] }
const time = (h: string, m = '00') => (+h <= 24 && +m < 60 ? `${String(+h % 24).padStart(2, '0')}:${m}` : null);

/** Prüft die Antwort der Bilderkennung. Was nicht zusammenpasst, fällt weg und muss von Hand ergänzt werden. */
export function parseReading(answer: string): RosterReading | null {
  const a = answer.lastIndexOf('</think>'); const s = a < 0 ? answer : answer.slice(a + 8);
  let j: any; try { j = JSON.parse(s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1)); } catch { return null; }
  if (!j || typeof j !== 'object' || !Array.isArray(j.days)) return null;
  const days = new Map<string, ReadDay>();
  if (j.found !== false && j.ambiguous !== true) for (const x of j.days.slice(0, 62)) {
    // Der Wochentag aus der Kopfzeile muss zum Datum passen, sonst ist die Spalte verrutscht.
    if (!isIsoDate(x?.date) || WD_SHORT[weekday(x.date)] !== String(x.weekday).slice(0, 2) || typeof x.text !== 'string') continue;
    const text = x.text.replace(/\s+/g, ' ').trim().slice(0, 40);
    const t = /(\d{1,2})[:.](\d{2})\s*(?:-|–|—|bis)\s*(\d{1,2})[:.](\d{2})/.exec(text);
    if (t) {
      const start = time(t[1], t[2]); const end = time(t[3], t[4]);
      if (start && end && start !== end) days.set(x.date, { date: x.date, start, end, text });
    } else if (/^(fz|frei|urlaub|krank(heit)?|u|x|[-–—/. ]*)$/i.test(text)) days.set(x.date, { date: x.date, start: null, end: null, text });
  }
  return { row: j.found !== false && typeof j.row === 'string' ? j.row.trim().slice(0, 60) : '', ambiguous: j.ambiguous === true, days: [...days.values()].sort((x, y) => x.date.localeCompare(y.date)) };
}
