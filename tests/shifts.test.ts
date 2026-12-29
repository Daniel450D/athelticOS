import { describe, expect, it } from 'vitest';
import { addDays, monday, weekday } from '../shared/dates.ts';
import { buildSessions } from '../shared/planner.ts';
import { clash, isIntensive } from '../shared/rebalance.ts';
import { parseReading, roster, workDay } from '../shared/shifts.ts';
import type { DayRule, Race, Routine, Shift } from '../shared/types.ts';
import { readRoster, VisionError } from '../worker/roster.ts';

const today = '2027-01-04';
const race: Race = { id: 'r', profile_id: 'p', name: 'R', date: '2027-06-20', type: 'olympic', priority: 'A', location: null, goal: null, km: null, climb: null };
const E: [string, string] = ['06:00', '14:00'], L: [string, string] = ['14:00', '22:00'], N: [string, string] = ['22:00', '06:00'];
const cycle = (pattern: ([string, string] | null)[], n = 84): Shift[] => Array.from({ length: n }, (_, i) => { const x = pattern[i % pattern.length]; return { date: addDays(today, i), start: x?.[0] ?? null, end: x?.[1] ?? null }; });
const make = (shifts: Shift[], day_rules?: DayRule[], routines?: Routine[], hours_base = 6) =>
  buildSessions({ hours_base, hours_max: hours_base * 1.5, cycle_start: today, level: 'fortgeschritten', ftp: 200, hr_max: 180, day_rules, routines }, [race], new Set(), today, undefined, [], null, roster(shifts)).filter((s) => s.date < addDays(today, 84));
const swimTue: DayRule[] = [null, 'swim', null, null, null, null, null];
const yoga: Routine = { day: 0, label: 'Kurs', time: '19:00', minutes: 60 };

describe('Plan mit Schichtdienst', () => {
  const patterns = { gemischt: [E, E, L, L, N, N, null, null], woche: [E, E, E, E, E, null, null, L, L, L, L, L, null, null, N, N, N, N, N, null, null], wochenende: [null, E, E, null, L, L, E] };
  for (const [k, pat] of Object.entries(patterns)) for (const rules of [undefined, swimTue]) it(`${k}, ${rules ? 'mit' : 'ohne'} Schwimmtag: hält Härte, Dauer und Abstand ein`, () => {
    const sh = cycle(pat); const r = roster(sh); const s = make(sh, rules, [yoga]);
    for (const x of s) {
      if (x.slot === 'routine') continue;
      const w = workDay(r, x.date);
      expect(x.minutes, x.key).toBeLessThanOrEqual(w.cap);
      if (!w.hard && ['runq', 'bikeq'].includes(x.slot)) expect(isIntensive(x), x.key).toBe(false);
      if (rules && weekday(x.date) === 1) expect(['swim', 'other'], x.key).toContain(x.sport);
    }
    for (const a of s) for (const b of s) if (a.key < b.key) expect(clash(a, b), `${a.key} ${b.key}`).toBe(false);
    // Jede Woche bleibt ein sinnvolles Training übrig.
    for (let i = 0; i < 12; i++) expect(s.filter((x) => monday(x.date) === addDays(today, 7 * i) && x.slot !== 'routine').length, `Woche ${i}`).toBeGreaterThanOrEqual(3);
  });
  it('ein freier Dienstplan ohne Einträge ändert nichts', () => expect(make([])).toEqual(make([], undefined, [])));
  it('Pause unter elf Stunden und Nächte verbieten Hartes, ein kurzer Termin nicht', () => {
    const r = roster([{ date: '2027-01-04', start: '08:00', end: '09:00' }, { date: '2027-01-05', start: '14:00', end: '22:00' }, { date: '2027-01-06', start: '06:00', end: '14:00' }, { date: '2027-01-08', start: '22:00', end: '06:00' }]);
    expect(workDay(r, '2027-01-04')).toMatchObject({ hard: true, cap: Infinity });
    expect(workDay(r, '2027-01-05').hint).toContain('Vormittag');
    expect(workDay(r, '2027-01-06').hard).toBe(false);
    expect(workDay(r, '2027-01-08').hard).toBe(false); expect(workDay(r, '2027-01-09').hint).toContain('ausschlafen');
  });
});

describe('Wöchentlicher Termin', () => {
  it('steht jede Woche fest, zählt zum Umfang und entfällt im Dienst', () => {
    const a = make([], undefined, [yoga]); const y = a.filter((s) => s.slot === 'routine');
    expect(y).toHaveLength(12); expect(y.every((s) => weekday(s.date) === 0 && s.title === 'Kurs' && s.minutes === 60)).toBe(true);
    const sum = (l: typeof a) => l.reduce((t, s) => t + s.minutes, 0);
    expect(sum(a)).toBeLessThan(sum(make([])) + 12 * 45);
    expect(make([{ date: today, start: '14:00', end: '20:00' }], undefined, [yoga]).filter((s) => s.slot === 'routine')).toHaveLength(11);
  });
});

const day = (date: string, weekday: string, text: unknown) => ({ date, weekday, text });
const week = { found: true, row: 'Muster Mia', days: [day('2027-01-04', 'Mo', '08:00-09:00'), day('2027-01-05', 'Di', 'Kasse 06:00-12:00 0:30'), day('2027-01-06', 'Mi', '14:00 – 20:00'), day('2027-01-07', 'Do', 'FZ'), day('2027-01-08', 'Fr', 'Urlaub'), day('2027-01-09', 'Sa', '22:00-06:00'), day('2027-01-10', 'So', '---')] };
describe('Foto ablesen', () => {
  it('liest Zeiten, freie Tage und Text drumherum', () => {
    const r = parseReading('<think>{x}</think>\n```json\n' + JSON.stringify(week) + '\n```')!;
    expect(r.row).toBe('Muster Mia');
    expect(r.days.map((d) => d.start && `${d.start}-${d.end}`)).toEqual(['08:00-09:00', '06:00-12:00', '14:00-20:00', null, null, '22:00-06:00', null]);
  });
  it('lässt Verrutschtes und Unklares offen statt zu raten', () => {
    const r = parseReading(JSON.stringify({ ...week, days: [day('2027-01-04', 'Di', '06:00-14:00'), day('2027-01-05', 'Di', '1?P'), day('2027-02-30', 'Mo', 'FZ'), day('2027-01-06', 'Mi', null), day('2027-01-07', 'Do', '0:30')] }))!;
    expect(r.days).toEqual([]);
    expect(parseReading('Das kann ich nicht lesen.')).toBeNull();
    expect(parseReading(JSON.stringify({ ...week, ambiguous: true }))).toMatchObject({ ambiguous: true, days: [] });
    expect(parseReading(JSON.stringify({ ...week, found: false }))).toMatchObject({ row: '', days: [] });
  });
  it('nimmt das zweite Modell, wenn das erste ausfällt, und meldet ein leeres Kontingent', async () => {
    const asked: string[] = [];
    const ai = { run: async (m: string) => { asked.push(m); if (asked.length === 1) throw new Error('timeout'); return { choices: [{ message: { content: JSON.stringify(week) } }] }; } };
    expect((await readRoster(ai, 'x', 'Mia', today)).days).toHaveLength(7); expect(new Set(asked).size).toBe(2);
    await expect(readRoster({ run: async () => { throw new Error('4006: you have used up your daily free allocation of 10,000 neurons'); } }, 'x', 'Mia', today)).rejects.toMatchObject({ status: 429 });
    await expect(readRoster(undefined, 'x', 'Mia', today)).rejects.toBeInstanceOf(VisionError);
  });
});
