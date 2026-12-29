import { addDays, diffDays } from './dates.ts';
import { DISH, DISHES, FOOD, type Aisle, type Food, type Pool } from './dishes.ts';
import { poolsFor } from './fuel.ts';
import type { Session } from './types.ts';

export type When = 'before' | 'after';
export interface Meal { pool: Pool; dish: string; swapped?: boolean }
export type MealDays = Record<string, Partial<Record<When, Meal>>>;
export interface KitchenWeek { start: string; days: MealDays; bought: Partial<Record<Food, number>>; stale: boolean }
/** Gilt für den ganzen Haushalt: Alle essen dasselbe. */
export interface Kitchen { persons: number; weeks: KitchenWeek[] }

type Load = Pick<Session, 'date' | 'slot' | 'sport' | 'minutes' | 'intensity'>;
export const heaviest = <T extends Load>(l: T[]): T | undefined => [...l].sort((a, b) => b.minutes * b.intensity - a.minutes * a.intensity)[0];

/** Je Tag richtet sich das Essen nach der härtesten Einheit im Haushalt. */
export function dayPools(sessions: Load[], week: string, from: string): [string, When, Pool][] {
  const out: [string, When, Pool][] = [];
  for (let i = 0; i < 7; i++) {
    const d = addDays(week, i); const s = d < from ? undefined : heaviest(sessions.filter((x) => x.date === d));
    if (!s) continue;
    const p = poolsFor(s);
    if (p.before) out.push([d, 'before', p.before]);
    out.push([d, 'after', p.after]);
  }
  return out;
}

/**
 * Stellt die Gerichte ab einem Tag zusammen, frühere Tage bleiben. Bevorzugt
 * werden Gerichte mit Zutaten, die ohnehin auf der Liste stehen. Dasselbe
 * Gericht kommt frühestens nach drei Tagen wieder, Fleisch und Fisch höchstens
 * einmal pro Woche.
 */
export function composeWeek(sessions: Load[], week: string, from = week, kept: MealDays = {}): MealDays {
  const days: MealDays = Object.fromEntries(Object.entries(kept).filter(([d]) => d < from));
  for (const [d, when, pool] of dayPools(sessions, week, from)) {
    const used = Object.entries(days).flatMap(([x, m]) => Object.values(m).map((v) => ({ date: x, dish: DISH.get(v!.dish)! }))).filter((u) => u.dish);
    const have = new Set(used.flatMap((u) => u.dish.items.map(([f]) => f)));
    const list = DISHES[pool]; const turn = Math.abs(diffDays('2026-01-01', d)) % list.length;
    const cost = (i: number) => {
      const x = list[(turn + i) % list.length]; const again = used.filter((u) => u.dish.id === x.id);
      const near = used.filter((u) => diffDays(u.date, d) < 2 && u.dish.items.filter(([f]) => x.items.some(([g]) => g === f)).length > 1).length;
      return x.items.filter(([f]) => !have.has(f)).length * 0.7 + near * 6 + again.length * 3 + (again.some((u) => diffDays(u.date, d) < 3) ? 8 : 0)
        + ((x.meat && used.some((u) => u.dish.meat)) || (x.fish && used.some((u) => u.dish.fish)) ? 50 : 0) + i * 0.4;
    };
    const best = list.map((_, i) => i).sort((a, b) => cost(a) - cost(b))[0];
    (days[d] ??= {})[when] = { pool, dish: list[(turn + best) % list.length].id };
  }
  return days;
}

/** Nächstes passendes Gericht für denselben Anlass. */
export function nextDish(m: Meal): string {
  const l = DISHES[m.pool]; return l[(l.findIndex((x) => x.id === m.dish) + 1) % l.length].id;
}

export const AISLES: [Aisle, string][] = [['frisch', 'Obst und Gemüse'], ['kuehl', 'Kühlregal'], ['tk', 'Tiefkühl'], ['vorrat', 'Vorrat']];
export interface Item { food: Food; grams: number; done: boolean }

export function shoppingList(w: Pick<KitchenWeek, 'days' | 'bought'>, persons: number): { aisle: string; items: Item[] }[] {
  const need = new Map<Food, number>();
  for (const m of Object.values(w.days)) for (const v of Object.values(m)) for (const [f, g] of DISH.get(v!.dish)?.items ?? []) need.set(f, (need.get(f) ?? 0) + g * persons);
  return AISLES.map(([a, aisle]) => ({
    aisle,
    items: [...need].filter(([f]) => FOOD[f][3] === a).map(([food, grams]) => ({ food, grams, done: (w.bought[food] ?? 0) >= grams })).sort((x, y) => FOOD[x.food][0].localeCompare(FOOD[y.food][0], 'de')),
  })).filter((g) => g.items.length);
}
