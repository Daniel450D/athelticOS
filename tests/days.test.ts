import { describe, expect, it } from 'vitest';
import { addDays, weekday } from '../shared/dates.ts';
import { buildSessions, buildWeeks } from '../shared/planner.ts';
import { clash, rebalance } from '../shared/rebalance.ts';
import type { DayRule, Race, Session } from '../shared/types.ts';

const today = '2027-01-04';
const race: Race = { id: 'r', profile_id: 'p', name: 'R', date: '2027-06-20', type: 'olympic', priority: 'A', location: null, goal: null, km: null, climb: null };
const tue = (r: DayRule): DayRule[] => [null, r, null, null, null, null, null];
const make = (day_rules: DayRule[] | undefined, hours_base = 5, races = [race]) => {
  const p = { hours_base, hours_max: hours_base * 1.5, cycle_start: today, level: 'fortgeschritten' as const, ftp: 200, hr_max: 180, day_rules };
  return { p, weeks: buildWeeks(p, races, today), s: buildSessions(p, races, new Set(), today) };
};
const on = (l: { date: string; slot: string; sport: string }[], d: number) => l.filter((x) => weekday(x.date) === d && x.slot !== 'race');

describe('Feste Tage', () => {
  it('Dienstag nur Schwimmen: jede Woche genau eine Schwimmeinheit, Freitag bleibt', () => {
    for (const h of [3.5, 5, 7, 9]) {
      const { s, weeks } = make(tue('swim'), h);
      expect(on(s, 1).every((x) => x.sport === 'swim'), `${h}`).toBe(true);
      for (const w of weeks.filter((x) => x.phase !== 'rennwoche')) {
        const wk = s.filter((x) => x.date >= w.start && x.date <= addDays(w.start, 6));
        expect(on(wk, 1), w.start).toHaveLength(1); expect(on(wk, 4).some((x) => x.sport === 'swim'), w.start).toBe(true);
        expect(wk.some((x) => x.slot === 'runq'), w.start).toBe(true); expect(wk.some((x) => x.slot === 'bikeq'), w.start).toBe(true);
      }
    }
  });
  it('trennt harte Einheiten weiterhin und wechselt Rad und Lauf ab', () => {
    const { s } = make(tue('swim'));
    for (const a of s) for (const b of s) if (a.key < b.key) expect(clash(a, b), `${a.key} ${b.key}`).toBe(false);
    expect(s.some((x) => x.slot === 'runq' && x.intensity === 4)).toBe(true); expect(s.some((x) => x.slot === 'bikeq' && x.intensity === 4)).toBe(true);
  });
  it('hält den Wochenumfang ein', () => {
    const { s, weeks } = make(tue('swim'), 6, []);
    for (const w of weeks.slice(0, 8)) {
      const h = s.filter((x) => x.date >= w.start && x.date <= addDays(w.start, 6)).reduce((t, x) => t + x.minutes, 0) / 60;
      expect(Math.abs(h - w.hours) / w.hours, `${w.start}: ${h} statt ${w.hours}`).toBeLessThan(0.25);
    }
  });
  it('lässt freie Tage frei und Pläne ohne Vorgaben unverändert', () => {
    expect(on(make(tue('off')).s, 1)).toEqual([]);
    expect(make(Array(7).fill(null)).s).toEqual(make(undefined).s);
  });
  it('legt beim Umlegen nichts Fremdes auf den festen Tag', () => {
    const { s, p } = make(tue('swim')); const all: Session[] = s.map((x, i) => ({ ...x, id: `${i}`, profile_id: 'p', status: 'planned', moved: 0, activity_id: null, feel: null }));
    for (const x of all.filter((y) => y.date >= '2027-02-01' && y.date <= '2027-02-07' && !['recovery', 'brick'].includes(y.slot))) for (const d of [2, 3, 4]) {
      const r = rebalance(all, x, addDays('2027-02-01', d), { blocked: new Set(), races: [race], today, rules: p.day_rules });
      for (const m of r.moves) { const y = all.find((z) => z.id === m.id)!; if (y.id !== x.id && weekday(m.date) === 1) expect(y.sport).toBe('swim'); }
    }
  });
});
