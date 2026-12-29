import { describe, expect, it } from 'vitest';
import { addDays, monday, weekday } from '../shared/dates.ts';
import { buildSessions, buildWeeks, raceSpec, suggestBase } from '../shared/planner.ts';
import type { Race } from '../shared/types.ts';

const today = '2026-12-29';
const profile = { hours_base: 6, hours_max: 9, cycle_start: monday(today), level: 'fortgeschritten' as const, ftp: 230, hr_max: 186 };
const race = (o: Partial<Race>): Race => ({ id: 'r1', profile_id: 'p', name: 'Rennen', date: '2027-06-20', type: 'olympic', priority: 'A', location: null, goal: null, km: null, climb: null, ...o });
const none = new Set<string>();

describe('3+1-Rhythmus', () => {
  it('steigert drei Wochen und entlastet in der vierten', () => {
    const w = buildWeeks(profile, [], today);
    expect(w.map((x) => x.cycle).slice(0, 8)).toEqual([1, 2, 3, 4, 1, 2, 3, 4]);
    for (let i = 0; i + 3 < w.length; i += 4) {
      expect(w[i + 1].hours).toBeGreaterThan(w[i].hours);
      expect(w[i + 2].hours).toBeGreaterThan(w[i + 1].hours);
      expect(w[i + 3].hours).toBeLessThan(w[i].hours);
    }
  });
  it('überschreitet die maximalen Wochenstunden nie', () => {
    const w = buildWeeks(profile, [race({ date: '2027-09-19' })], today);
    expect(Math.max(...w.map((x) => x.hours))).toBeLessThanOrEqual(9);
  });
  it('bleibt beim Neuberechnen in späteren Wochen gleich', () => {
    const r = [race({})];
    const a = buildWeeks(profile, r, today); const b = buildWeeks(profile, r, addDays(today, 17));
    expect(b.slice(0, a.length)).toEqual(a);
  });
});

describe('Wochenstruktur', () => {
  const s = buildSessions(profile, [race({})], none, today);
  it('legt Schwimmen auf Freitag und lange Einheiten aufs Wochenende', () => {
    const normal = s.filter((x) => x.date < '2027-06-01');
    expect(normal.filter((x) => x.slot === 'swim').every((x) => weekday(x.date) === 4)).toBe(true);
    expect(normal.filter((x) => x.slot === 'longrun').every((x) => weekday(x.date) === 6)).toBe(true);
    expect(normal.filter((x) => x.slot === 'longride').every((x) => weekday(x.date) === 5)).toBe(true);
  });
  it('plant nach jedem langen Lauf genau einen Tag aktive Erholung', () => {
    const horizon = s.at(-1)!.date;
    for (const l of s.filter((x) => x.slot === 'longrun')) {
      const next = addDays(l.date, 1);
      if (next > horizon) continue;
      expect(s.filter((x) => x.date === next).map((x) => x.slot)).toEqual(['recovery']);
    }
  });
  it('vergibt eindeutige Schlüssel und deckt vier Disziplinen ab', () => {
    expect(new Set(s.map((x) => x.key)).size).toBe(s.length);
    expect(new Set(s.filter((x) => x.date < addDays(today, 7)).map((x) => x.sport)).size).toBe(4);
  });
  it('trifft den Wochenumfang ungefähr', () => {
    const w = buildWeeks(profile, [], today);
    const all = buildSessions(profile, [], none, today);
    for (const k of w.slice(1, 8)) {
      const h = all.filter((x) => x.date >= k.start && x.date <= addDays(k.start, 6)).reduce((t, x) => t + x.minutes, 0) / 60;
      expect(Math.abs(h - k.hours) / k.hours, `${k.start}: ${h} statt ${k.hours}`).toBeLessThan(0.2);
    }
  });
});

describe('Wettkämpfe', () => {
  it('entlastet vor einem A-Rennen und erholt danach', () => {
    const w = buildWeeks(profile, [race({ type: 'half' })], today);
    const i = w.findIndex((x) => x.phase === 'rennwoche');
    expect(w[i].start).toBe('2027-06-14');
    expect([w[i - 2].phase, w[i - 1].phase, w[i + 1].phase]).toEqual(['tapering', 'tapering', 'uebergang']);
  });
  it('plant auf mehrere Rennen und beginnt nach dem ersten neu', () => {
    const rs = [race({}), race({ id: 'r2', date: '2027-08-29', type: 'half' }), race({ id: 'r3', date: '2027-05-09', type: 'run10', priority: 'B' })];
    const w = buildWeeks(profile, rs, today);
    expect(w.filter((x) => x.phase === 'rennwoche')).toHaveLength(2);
    const i = w.findIndex((x) => x.phase === 'uebergang');
    expect(w.slice(i + 1, i + 4).map((x) => x.cycle)).toEqual([1, 2, 3]);
    const s = buildSessions(profile, rs, none, today);
    expect(s.filter((x) => x.slot === 'race').map((x) => x.date).sort()).toEqual(['2027-05-09', '2027-06-20', '2027-08-29']);
    expect(new Set(s.map((x) => x.key)).size).toBe(s.length);
  });
  it('legt am Tag vor einem Rennen nichts Hartes', () => {
    for (let d = 0; d < 7; d++) for (const priority of ['A', 'B'] as const) {
      const r = race({ date: addDays('2027-06-14', d), priority });
      const s = buildSessions(profile, [r], none, today).filter((x) => x.date === addDays(r.date, -1));
      expect(s.filter((x) => ['longrun', 'longride', 'bikeq', 'runq'].includes(x.slot)), `${r.date} ${priority}`).toEqual([]);
    }
  });
});

describe('Lauf- und Radziele', () => {
  const hours = (o: Partial<Race>, sport: string) => buildSessions(profile, [race(o)], none, today).filter((x) => x.sport === sport && x.slot !== 'race' && x.date < '2027-05-01').reduce((t, x) => t + x.minutes, 0) / 60;
  it('verschiebt das Gewicht auf die Sportart des Ziels, ohne eine andere zu streichen', () => {
    const run = { type: 'runhalf' as const }; const bike = { type: 'bike' as const, km: 150, climb: 1500 };
    expect(hours(run, 'run')).toBeGreaterThan(hours({}, 'run') * 1.2); expect(hours(bike, 'bike')).toBeGreaterThan(hours({}, 'bike') * 1.15);
    for (const o of [run, bike]) for (const s of ['swim', 'bike', 'run', 'strength']) expect(hours(o, s), `${o.type} ${s}`).toBeGreaterThan(5);
  });
  it('hält Umfang, Ruhetage und Rhythmus auch hier ein', () => {
    for (const o of [{ type: 'marathon' as const }, { type: 'run' as const, km: 60, climb: 2000 }, { type: 'bike' as const, km: 60 }, { type: 'bike' as const, km: 220, climb: 3000 }]) {
      const r = [race(o)]; const s = buildSessions(profile, r, none, today);
      expect(s.some((x) => x.slot === 'brick')).toBe(false);
      for (const l of s.filter((x) => x.slot === 'longrun' && x.date < '2027-06-20')) expect(s.filter((x) => x.date === addDays(l.date, 1)).map((x) => x.slot)).toEqual(['recovery']);
      for (const k of buildWeeks(profile, r, today).slice(1, 16)) {
        const h = s.filter((x) => x.date >= k.start && x.date <= addDays(k.start, 6)).reduce((t, x) => t + x.minutes, 0) / 60;
        expect(Math.abs(h - k.hours) / k.hours, `${JSON.stringify(o)} ${k.start}: ${h} statt ${k.hours}`).toBeLessThan(0.25);
      }
    }
  });
  it('schätzt freie Strecken aus Kilometern und Höhenmetern', () => {
    expect(raceSpec({ type: 'run', km: 15, climb: 0 }).runCap).toBe(90); expect(raceSpec({ type: 'run', km: 25, climb: 1000 }).runCap).toBe(165);
    expect(raceSpec({ type: 'bike', km: 200, climb: 3000 }).rideCap).toBeGreaterThan(raceSpec({ type: 'bike', km: 80, climb: 0 }).rideCap);
  });
  it('lässt einen Start aus dem Training die Gewichtung nicht ändern', () => {
    expect(hours({ type: 'run10', priority: 'C' }, 'swim')).toBeGreaterThan(hours({ type: 'run10' }, 'swim'));
  });
});

describe('Kalender', () => {
  it('lässt gesperrte Tage frei und weicht aus', () => {
    const fr = '2027-01-08'; const so = '2027-01-10';
    const s = buildSessions(profile, [], new Set([fr, so]), today);
    expect(s.filter((x) => x.date === fr || x.date === so)).toEqual([]);
    const wk = s.filter((x) => x.date >= '2027-01-04' && x.date <= so);
    expect(weekday(wk.find((x) => x.slot === 'longrun')!.date)).toBe(5);
    expect(wk.some((x) => x.slot === 'swim')).toBe(true);
  });
  it('kommt mit komplett gesperrten Wochen zurecht', () => {
    const off = new Set(Array.from({ length: 14 }, (_, i) => addDays('2027-01-04', i)));
    expect(buildSessions(profile, [], off, today).some((x) => off.has(x.date))).toBe(false);
  });
});

it('schlägt einen vorsichtigen Startumfang vor', () => {
  expect(suggestBase(null, 10)).toBe(6.5);
  expect(suggestBase(20, 10)).toBeLessThanOrEqual(10 / 1.16);
  expect(suggestBase(4, 10)).toBeCloseTo(4.2);
});
