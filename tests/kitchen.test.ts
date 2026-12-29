import { describe, expect, it } from 'vitest';
import credits_ from '../src/ui/bildnachweise.json';
import { amount, DISH } from '../shared/dishes.ts';
import { composeWeek, nextDish, shoppingList } from '../shared/kitchen.ts';
import { buildSessions } from '../shared/planner.ts';
import { addDays, diffDays } from '../shared/dates.ts';

const profile = { hours_base: 7, hours_max: 10, cycle_start: '2027-01-04', level: 'fortgeschritten' as const, ftp: 230, hr_max: 186 };
const plan = buildSessions(profile, [], new Set(), '2027-01-04');
const weeks = Array.from({ length: 12 }, (_, i) => addDays('2027-01-04', i * 7));

const credits = credits_ as { id: string; author: string; license: string; url: string }[];
describe('Küche', () => {
  it('plant jeden Trainingstag, ohne schnelle Wiederholung und mit wenig Fleisch', () => {
    for (const w of weeks) {
      const days = composeWeek(plan, w); const l = Object.entries(days).flatMap(([d, m]) => Object.values(m).map((v) => ({ d, x: DISH.get(v!.dish)! })));
      const training = new Set(plan.filter((s) => s.date >= w && s.date <= addDays(w, 6)).map((s) => s.date));
      expect(new Set(Object.keys(days))).toEqual(training);
      expect(l.filter((m) => m.x.meat).length).toBeLessThanOrEqual(1); expect(l.filter((m) => m.x.fish).length).toBeLessThanOrEqual(1);
      l.forEach((a, i) => l.slice(i + 1).forEach((b) => { if (a.x.id === b.x.id) expect(diffDays(a.d, b.d), `${w} ${a.x.name}`).toBeGreaterThanOrEqual(2); }));
    }
  });
  it('rechnet die Liste genau aus den Gerichten der Woche', () => {
    const days = composeWeek(plan, weeks[0]); const list = shoppingList({ days, bought: {} }, 2).flatMap((g) => g.items);
    const sum = Object.values(days).flatMap((m) => Object.values(m)).reduce((t, v) => t + DISH.get(v!.dish)!.items.reduce((s, [, g]) => s + g, 0), 0);
    expect(list.reduce((t, i) => t + i.grams, 0)).toBe(sum * 2); expect(list.every((i) => !i.done)).toBe(true);
    const f = list[0]; const done = (p: number) => shoppingList({ days, bought: { [f.food]: f.grams } }, p).flatMap((g) => g.items).find((i) => i.food === f.food)!.done;
    expect(done(2)).toBe(true); expect(done(3)).toBe(false);
  });
  it('lässt Vergangenes stehen, tauscht im selben Rahmen und schreibt Mengen lesbar', () => {
    const a = composeWeek(plan, weeks[0]); expect(composeWeek(plan, weeks[0], '2027-01-07', a)).toEqual(a);
    expect(nextDish({ pool: 'rennen', dish: 'haferbrei-skyr' })).toBe('milchreis');
    expect([amount('ei', 330), amount('banane', 180), amount('reis', 1210), amount('sojadrink', 700)]).toEqual(['6 Eier', '1,5 Bananen', '1,3\u00a0kg', '700\u00a0ml']);
  });
  it('nennt zu jedem Foto die Quelle', () => {
    const pics = import.meta.glob('/public/gerichte/*.webp');
    expect(Object.keys(pics).sort()).toEqual(credits.map((c) => `/public/gerichte/${c.id}.webp`).sort());
    for (const c of credits) { expect(DISH.has(c.id), c.id).toBe(true); expect(c.author && c.license && c.url, c.id).toBeTruthy(); }
  });
});
