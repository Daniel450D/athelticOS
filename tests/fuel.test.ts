import { describe, expect, it } from 'vitest';
import { addDays } from '../shared/dates.ts';
import { DISHES, pickDishes } from '../shared/dishes.ts';
import { fuelFor } from '../shared/fuel.ts';

const all = Object.values(DISHES).flat();
describe('Gerichte', () => {
  it('kommen ohne Weizen und Laktose aus', () => {
    for (const d of all) {
      expect(d.parts).not.toMatch(/weizen|dinkel|gries|couscous|bulgur|seitan|sojasoße|milch(?!reis)(?<!kokosmilch)/i);
      for (const m of d.parts.match(/\S+ (Magerquark|Skyr)/g) ?? []) expect(m).toMatch(/^laktosefrei/);
      for (const m of d.parts.match(/\S+ Brot/g) ?? []) expect(m).toBe('glutenfreies Brot');
    }
  });
  it('liefern genug Eiweiß und selten Fleisch', () => {
    for (const k of ['langDanach', 'danach', 'kraftDanach', 'abendsDanach'] as const) for (const d of DISHES[k]) { expect(d.protein, d.name).toBeGreaterThanOrEqual(23); expect(d.protein, d.name).toBeLessThanOrEqual(40); }
    for (const d of DISHES.mahlzeitVorher) { expect(d.protein, d.name).toBeGreaterThanOrEqual(15); expect(d.protein, d.name).toBeLessThanOrEqual(26); }
    for (const d of DISHES.kleinVorher) { expect(d.protein, d.name).toBeGreaterThanOrEqual(10); expect(d.protein, d.name).toBeLessThanOrEqual(16); }
    for (const d of DISHES.langDanach) expect(d.carbs, d.name).toBeGreaterThanOrEqual(60);
    expect(new Set(all.filter((d) => d.meat).map((d) => d.name)).size).toBe(1);
  });
  it('wechseln täglich und wiederholen sich nicht am selben Tag', () => {
    const a = pickDishes('danach', '2027-01-05'); const b = pickDishes('danach', addDays('2027-01-05', 1));
    expect(new Set(a.map((d) => d.name)).size).toBe(3); expect(a[0].name).not.toBe(b[0].name);
    expect(fuelFor({ slot: 'longride', sport: 'bike', minutes: 150, intensity: 2, date: '2027-01-09' }, 75).after.dishes).toHaveLength(3);
  });
});
