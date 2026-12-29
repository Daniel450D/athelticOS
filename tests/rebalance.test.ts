import { describe, expect, it } from 'vitest';
import { addDays, monday, weekday } from '../shared/dates.ts';
import { buildSessions, buildWeeks } from '../shared/planner.ts';
import { clash, rebalance } from '../shared/rebalance.ts';
import type { Race, Session } from '../shared/types.ts';

const today = '2026-12-29';
const profile = { hours_base: 7.7, hours_max: 10, cycle_start: monday(today), level: 'fortgeschritten' as const, ftp: 230, hr_max: 186 };
const race: Race = { id: 'r1', profile_id: 'p', name: 'R', date: '2027-04-18', type: 'olympic', priority: 'A', location: null, goal: null, km: null, climb: null };
const full = (l: ReturnType<typeof buildSessions>): Session[] => l.map((s, i) => ({ ...s, id: String(i), profile_id: 'p', status: 'planned', moved: 0, activity_id: null, feel: null }));
const plan = full(buildSessions(profile, [race], new Set(), today));
const ctx = { blocked: new Set<string>(), races: [race], today };
const clashes = (l: Pick<Session, 'slot' | 'intensity' | 'date'>[]) => l.flatMap((a, i) => l.slice(i + 1).filter((b) => clash(a, b)).map((b) => `${a.date} ${a.slot} / ${b.date} ${b.slot}`));
const apply = (l: Session[], m: { id: string; date: string; soft: boolean }[]) => l.map((s) => { const c = m.find((x) => x.id === s.id); return c ? { ...s, date: c.date, intensity: c.soft ? (2 as const) : s.intensity } : s; });

describe('Grundplan', () => {
  it('hat keine zwei intensiven Einheiten nacheinander', () => expect(clashes(plan)).toEqual([]));
  it('hält das auch mit gesperrten Tagen ein', () => {
    for (let d = 0; d < 7; d++) for (const e of [1, 2, 3]) {
      const off = new Set([addDays('2027-02-15', d), addDays('2027-02-15', (d + e) % 7)]);
      expect(clashes(buildSessions(profile, [race], off, today)), [...off].join()).toEqual([]);
    }
  });
  it('plant um Verschobenes herum', () => {
    const b = plan.find((s) => s.slot === 'bikeq' && s.date > '2027-02-01')!; const ws = monday(b.date); const wed = addDays(ws, 2);
    const next = buildSessions(profile, [race], new Set(), today, buildWeeks(profile, [race], today), [{ key: b.key, date: wed, slot: 'bikeq', intensity: 4, status: 'planned' }]);
    expect(next.some((s) => s.key === b.key)).toBe(false);
    expect(clashes([...next, { slot: 'bikeq', intensity: 4, date: wed }])).toEqual([]);
  });
});

describe('Umlegen', () => {
  const week = plan.filter((s) => s.date >= '2027-02-01' && s.date <= '2027-02-07');
  it('verteilt jede Einheit auf jeden Tag ohne intensive Nachbarn', () => {
    let total = 0; const left: string[] = []; const t = performance.now();
    for (const s of week.filter((x) => !['recovery', 'brick'].includes(x.slot))) for (let i = 0; i < 7; i++) {
      const d = addDays('2027-02-01', i); if (d === s.date) continue;
      const r = rebalance(plan, s, d, ctx); const after = apply(plan, r.moves); total++;
      expect(after.find((x) => x.id === s.id)!.date).toBe(d);
      if (clashes(after).length) { left.push(`${s.slot}→${weekday(d)}: ${clashes(after)}`); expect(r.conflicts.length).toBeGreaterThan(0); }
      for (const m of r.moves) expect(m.date >= today).toBe(true);
    }
    console.log(`${total} Fälle, ${left.length} mit Rest, ${Math.round((performance.now() - t) / total)} ms je Fall`, left);
    expect(left.every((l) => l.startsWith('long'))).toBe(true);
  });
  it('lässt den Rest in Ruhe, wenn es passt', () => {
    const s = week.find((x) => x.slot === 'strength')!;
    const free = [0, 1, 2, 3, 4].map((i) => rebalance(plan, s, addDays('2027-02-01', i), ctx).moves.length);
    expect(Math.min(...free)).toBeLessThanOrEqual(1);
  });
  it('nimmt die Erholung mit dem langen Lauf mit', () => {
    const s = week.find((x) => x.slot === 'longrun')!; const r = rebalance(plan, s, '2027-02-05', ctx); const after = apply(plan, r.moves);
    expect(after.some((x) => x.slot === 'recovery' && x.date === '2027-02-06')).toBe(true);
  });
  it('meidet gesperrte Tage und rührt Erledigtes nicht an', () => {
    const b = week.find((x) => x.slot === 'bikeq')!; const run = week.find((x) => x.slot === 'runq')!;
    const l = plan.map((x) => (x.id === run.id ? { ...x, status: 'done' as const } : x)); const off = new Set(['2027-02-05']);
    const r = rebalance(l, b, addDays(run.date, 1), { ...ctx, blocked: off });
    expect(r.moves.some((m) => m.id === run.id)).toBe(false); expect(r.moves.some((m) => m.id !== b.id && off.has(m.date))).toBe(false);
    expect(r.moves.find((m) => m.id === b.id)!.soft).toBe(true);
  });
});

it('langer Lauf in die Vorwoche umgelegt: nur eine aktive Erholung am Folgetag', () => {
  const p = { ...profile, cycle_start: '2027-01-04' };
  const key = '2027-01-04:longrun';
  const fixed = [
    { key, date: '2027-01-02', slot: 'longrun' as const, intensity: 2 as const, status: 'planned' as const },
    { key: '2027-01-11:recovery', date: '2027-01-03', slot: 'recovery' as const, intensity: 1 as const, status: 'planned' as const },
  ];
  const out = buildSessions(p, [race], new Set(), today, undefined, fixed);
  expect(out.filter((s) => s.date === '2027-01-03' && s.slot === 'recovery')).toHaveLength(0);
});
