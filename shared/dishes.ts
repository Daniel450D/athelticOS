import { diffDays } from './dates.ts';

export type Aisle = 'frisch' | 'kuehl' | 'tk' | 'vorrat';
/** Eiweiß und Kohlenhydrate je 100 g, gerundete übliche Nährwerte. Trockenware roh gewogen. */
export const FOOD = {
  hafer: ['Haferflocken', 13, 59, 'vorrat'], reis: ['Reis', 7, 78, 'vorrat'], milchreis: ['Milchreis (Rundkornreis)', 7, 78, 'vorrat'], hirse: ['Hirse', 11, 69, 'vorrat'], quinoa: ['Quinoa', 14, 58, 'vorrat'],
  reisnudeln: ['Reisnudeln', 7, 79, 'vorrat'], linsennudeln: ['Nudeln aus roten Linsen', 25, 53, 'vorrat'], reiswaffeln: ['Reiswaffeln', 8, 80, 'vorrat'], brot: ['glutenfreies Brot', 4, 45, 'vorrat'], tortilla: ['Mais-Tortillas', 6, 44, 'vorrat'],
  linsen: ['rote Linsen', 24, 50, 'vorrat'], berglinsen: ['Berglinsen', 24, 49, 'vorrat'], kichererbsen: ['Kichererbsen (Dose, abgetropft)', 7, 17, 'vorrat'], bohnen: ['Kidneybohnen (Dose, abgetropft)', 8, 15, 'vorrat'], mais: ['Mais (Dose, abgetropft)', 3, 16, 'vorrat'],
  tomaten: ['passierte Tomaten', 1.3, 5, 'vorrat'], kokos: ['Kokosmilch', 1.5, 3, 'vorrat'], sojadrink: ['Sojadrink', 3.3, 1, 'vorrat'], apfelmus: ['Apfelmus', 0.3, 17, 'vorrat'], honig: ['Honig', 0, 80, 'vorrat'], kerne: ['Kürbiskerne', 30, 5, 'vorrat'],
  tofu: ['Tofu', 14, 2, 'kuehl'], tempeh: ['Tempeh', 19, 8, 'kuehl'], ei: ['Ei', 12.5, 0.7, 'kuehl'], quark: ['laktosefreier Magerquark', 12, 4, 'kuehl'], skyr: ['laktosefreier Skyr', 10.5, 4, 'kuehl'], lachs: ['Lachs', 20, 0, 'kuehl'], haehnchen: ['Hähnchenbrust', 23, 0, 'kuehl'],
  erbsen: ['Erbsen', 5.5, 11, 'tk'], edamame: ['Edamame, geschält', 11, 8, 'tk'], beeren: ['Beeren', 1, 7, 'tk'], spinat: ['Spinat', 2.8, 1, 'tk'],
  kartoffeln: ['Kartoffeln', 2, 15, 'frisch'], suesskartoffeln: ['Süßkartoffeln', 1.6, 20, 'frisch'], banane: ['Bananen', 1, 20, 'frisch'], moehren: ['Möhren', 1, 7, 'frisch'], zucchini: ['Zucchini', 1.6, 2, 'frisch'], paprika: ['Paprika', 1, 6, 'frisch'], brokkoli: ['Brokkoli', 3, 3, 'frisch'],
} as const satisfies Record<string, readonly [string, number, number, Aisle]>;
export type Food = keyof typeof FOOD;

export interface Dish { id: string; name: string; protein: number; carbs: number; parts: string; items: [Food, number][]; meat: boolean; fish: boolean }

const EGG = 55; // essbarer Anteil eines Eis der Größe M
const BANANA = 120;
/** Menge in haushaltsüblicher Schreibweise. */
export function amount(f: Food, g: number): string {
  if (f === 'ei') { const n = Math.ceil(g / EGG); return `${n} ${n === 1 ? 'Ei' : 'Eier'}`; }
  if (f === 'banane') { const n = Math.ceil((g / BANANA) * 2) / 2; return n === 0.5 ? '½ Banane' : `${String(n).replace('.', ',')} ${n === 1 ? 'Banane' : 'Bananen'}`; }
  const [small, big] = f === 'sojadrink' ? ['ml', 'l'] : ['g', 'kg'];
  return g >= 1000 ? `${String(Math.ceil(g / 100 - 1e-9) / 10).replace('.', ',')}\u00a0${big}` : `${g}\u00a0${small}`;
}
export const label = (f: Food, g: number) => (f === 'ei' || f === 'banane' ? amount(f, g) : `${amount(f, g)} ${FOOD[f][0]}`);

const dish = (id: string, name: string, parts: Partial<Record<Food, number>>): Dish => {
  const items = Object.entries(parts) as [Food, number][];
  const sum = (i: 1 | 2) => Math.round(items.reduce((t, [f, g]) => t + (FOOD[f][i] * g) / 100, 0));
  return { id, name, protein: sum(1), carbs: sum(2), items, meat: 'haehnchen' in parts, fish: 'lachs' in parts, parts: items.map(([f, g]) => label(f, g)).join(', ') };
};

/** Alle Gerichte ohne Weizen und Laktose, Mengen für eine Portion. Zu jeder Kennung gehört ein Bild in public/gerichte. */
const LIST: Dish[] = [
  dish('haferbrei-skyr', 'Haferbrei mit Skyr und Banane', { hafer: 80, skyr: 100, banane: 120 }),
  dish('gebratener-reis', 'Gebratener Reis mit Ei', { reis: 90, ei: 2 * EGG, moehren: 80 }),
  dish('milchreis', 'Milchreis mit Sojadrink und Beeren', { milchreis: 80, sojadrink: 350, beeren: 80, honig: 15 }),
  dish('hirsebrei', 'Hirsebrei mit Quark und Apfelmus', { hirse: 80, quark: 100, apfelmus: 100 }),
  dish('kartoffeln-quark', 'Kartoffeln mit Kräuterquark', { kartoffeln: 400, quark: 150 }),
  dish('skyr-banane', 'Skyr mit Banane und Honig', { skyr: 120, banane: 120, honig: 10 }),
  dish('bananenshake', 'Bananenshake mit Sojadrink', { banane: 120, sojadrink: 300, hafer: 20 }),
  dish('brot-ei', 'Brot mit Ei', { brot: 80, ei: EGG }),
  dish('reiswaffeln', 'Reiswaffeln mit Quark und Honig', { reiswaffeln: 30, quark: 80, honig: 15 }),
  dish('haferbrei-klein', 'Kleiner Haferbrei mit Banane', { hafer: 50, sojadrink: 200, banane: 60 }),
  dish('quark-beeren', 'Quark mit Beeren und Haferflocken', { quark: 200, beeren: 100, hafer: 40 }),
  dish('dal', 'Linsen-Dal mit Reis und Spinat', { linsen: 70, reis: 70, spinat: 100, kokos: 50 }),
  dish('omelett', 'Omelett mit Spinat und Kartoffeln', { ei: 3 * EGG, kartoffeln: 250, spinat: 100 }),
  dish('tofu-bowl', 'Reis-Bowl mit Tofu und Edamame', { tofu: 150, reis: 80, edamame: 80 }),
  dish('chili', 'Chili sin Carne mit Reis', { bohnen: 180, tofu: 80, reis: 70, mais: 50, tomaten: 150 }),
  dish('linsennudeln', 'Linsennudeln mit Tomatensoße', { linsennudeln: 100, tomaten: 200, zucchini: 100 }),
  dish('curry', 'Kichererbsen-Curry mit Quinoa', { kichererbsen: 200, quinoa: 70, paprika: 150, kokos: 50 }),
  dish('lachs', 'Lachs mit Kartoffeln und Erbsen', { lachs: 120, kartoffeln: 350, erbsen: 100 }),
  dish('tempeh', 'Tempeh mit Süßkartoffeln und Brokkoli', { tempeh: 130, suesskartoffeln: 350, brokkoli: 150 }),
  dish('ofenkartoffeln', 'Ofenkartoffeln mit Kräuterquark', { kartoffeln: 400, quark: 180, kerne: 15 }),
  dish('nudelsuppe', 'Reisnudelsuppe mit Tofu und Ei', { reisnudeln: 60, tofu: 100, ei: EGG, moehren: 150 }),
  dish('haehnchen', 'Hähnchen mit Reis und Brokkoli', { haehnchen: 120, reis: 90, brokkoli: 200 }),
  dish('tortillas', 'Mais-Tortillas mit Bohnen und Ei', { tortilla: 100, bohnen: 120, ei: 2 * EGG }),
  dish('linsensalat', 'Linsensalat mit Ei', { berglinsen: 70, ei: 2 * EGG, paprika: 150 }),
  dish('skyr-kerne', 'Skyr mit Banane und Kürbiskernen', { skyr: 230, banane: 120, kerne: 10 }),
  dish('tofu-ruehrei', 'Tofu-Rührei auf Brot', { tofu: 170, brot: 80, paprika: 100 }),
  dish('linsensuppe', 'Linsensuppe mit Kartoffeln', { linsen: 90, kartoffeln: 150, moehren: 150 }),
];
export const DISH = new Map(LIST.map((d) => [d.id, d]));
const of = (...ids: string[]) => ids.map((i) => DISH.get(i)!);

export const DISHES = {
  mahlzeitVorher: of('haferbrei-skyr', 'gebratener-reis', 'milchreis', 'hirsebrei', 'kartoffeln-quark'),
  kleinVorher: of('skyr-banane', 'bananenshake', 'brot-ei', 'reiswaffeln', 'haferbrei-klein'),
  rennen: of('milchreis', 'haferbrei-skyr'),
  langDanach: of('tofu-bowl', 'linsennudeln', 'lachs', 'dal', 'chili', 'ofenkartoffeln', 'haehnchen', 'curry', 'tempeh'),
  danach: of('linsennudeln', 'quark-beeren', 'tofu-bowl', 'curry', 'omelett', 'chili', 'tempeh', 'dal', 'ofenkartoffeln'),
  kraftDanach: of('quark-beeren', 'tortillas', 'linsensalat', 'skyr-kerne', 'tofu-ruehrei'),
  abendsDanach: of('nudelsuppe', 'omelett', 'dal', 'quark-beeren', 'linsensuppe'),
} satisfies Record<string, Dish[]>;
export type Pool = keyof typeof DISHES;

/** Wechselt täglich durch, damit nicht immer dasselbe dasteht. */
export function pickDishes(pool: Pool, date: string, n = 3): Dish[] {
  const l = DISHES[pool]; const start = Math.abs(diffDays('2026-01-01', date)) % l.length;
  return Array.from({ length: Math.min(n, l.length) }, (_, i) => l[(start + i) % l.length]);
}
