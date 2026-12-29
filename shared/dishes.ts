import { diffDays } from './dates.ts';

/** Eiweiß und Kohlenhydrate je 100 g, gerundete übliche Nährwerte. Trockenware roh gewogen. */
const FOOD = {
  hafer: ['Haferflocken', 13, 59], reis: ['Reis', 7, 78], milchreis: ['Milchreis (Rundkornreis)', 7, 78], hirse: ['Hirse', 11, 69], quinoa: ['Quinoa', 14, 58],
  reisnudeln: ['Reisnudeln', 7, 79], linsennudeln: ['Nudeln aus roten Linsen', 25, 53], reiswaffeln: ['Reiswaffeln', 8, 80], brot: ['glutenfreies Brot', 4, 45], tortilla: ['Mais-Tortillas', 6, 44],
  kartoffeln: ['Kartoffeln', 2, 15], suesskartoffeln: ['Süßkartoffeln', 1.6, 20], linsen: ['rote Linsen', 24, 50], berglinsen: ['Berglinsen', 24, 49],
  kichererbsen: ['Kichererbsen aus der Dose', 7, 17], bohnen: ['Kidneybohnen aus der Dose', 8, 15], erbsen: ['Erbsen', 5.5, 11], edamame: ['Edamame, geschält', 11, 8], mais: ['Mais', 3, 16],
  tofu: ['Tofu', 14, 2], tempeh: ['Tempeh', 19, 8], ei: ['Ei', 12.5, 0.7], quark: ['laktosefreier Magerquark', 12, 4], skyr: ['laktosefreier Skyr', 10.5, 4], sojadrink: ['Sojadrink', 3.3, 1],
  lachs: ['Lachs', 20, 0], haehnchen: ['Hähnchenbrust', 23, 0], kerne: ['Kürbiskerne', 30, 5],
  banane: ['Banane', 1, 20], beeren: ['Beeren', 1, 7], apfelmus: ['Apfelmus', 0.3, 17], honig: ['Honig', 0, 80], tomaten: ['passierte Tomaten', 1.3, 5], spinat: ['Spinat', 2.8, 1], gemuese: ['Gemüse', 1.5, 5], kokos: ['Kokosmilch', 1.5, 3],
} as const satisfies Record<string, readonly [string, number, number]>;
type Food = keyof typeof FOOD;

export interface Dish { name: string; protein: number; carbs: number; parts: string; meat: boolean }

const EGG = 55; // essbarer Anteil eines Eis der Größe M
const dish = (name: string, parts: Partial<Record<Food, number>>): Dish => {
  const list = Object.entries(parts) as [Food, number][];
  const sum = (i: 1 | 2) => Math.round(list.reduce((t, [f, g]) => t + (FOOD[f][i] * g) / 100, 0));
  return {
    name, protein: sum(1), carbs: sum(2), meat: 'haehnchen' in parts,
    parts: list.map(([f, g]) => (f === 'ei' ? `${g / EGG} ${g > EGG ? 'Eier' : 'Ei'}` : `${g}\u00a0${f === 'sojadrink' ? 'ml' : 'g'} ${FOOD[f][0]}`)).join(', '),
  };
};

const quarkBowl = dish('Quark mit Beeren und Haferflocken', { quark: 200, beeren: 100, hafer: 40 });
const dal = dish('Linsen-Dal mit Reis und Spinat', { linsen: 70, reis: 70, spinat: 100, kokos: 50 });
const omelett = dish('Omelett mit Spinat und Kartoffeln', { ei: 3 * EGG, kartoffeln: 250, spinat: 100 });
const tofuBowl = dish('Reis-Bowl mit Tofu und Edamame', { tofu: 150, reis: 80, edamame: 80 });
const chili = dish('Chili sin Carne mit Reis', { bohnen: 180, tofu: 80, reis: 70, mais: 50, tomaten: 150 });
const pasta = dish('Linsennudeln mit Tomatensoße', { linsennudeln: 100, tomaten: 200, gemuese: 100 });
const curry = dish('Kichererbsen-Curry mit Quinoa', { kichererbsen: 200, quinoa: 70, gemuese: 150, kokos: 50 });
const lachs = dish('Lachs mit Kartoffeln und Erbsen', { lachs: 120, kartoffeln: 350, erbsen: 100 });
const tempeh = dish('Tempeh mit Süßkartoffeln und Gemüse', { tempeh: 130, suesskartoffeln: 350, gemuese: 150 });
const ofen = dish('Ofenkartoffeln mit Kräuterquark', { kartoffeln: 400, quark: 180, kerne: 15 });
const suppe = dish('Reisnudelsuppe mit Tofu und Ei', { reisnudeln: 60, tofu: 100, ei: EGG, gemuese: 150 });
const porridge = dish('Haferbrei mit Skyr und Banane', { hafer: 80, skyr: 100, banane: 120 });
const milchreis = dish('Milchreis mit Sojadrink und Beeren', { milchreis: 80, sojadrink: 350, beeren: 80, honig: 15 });

/** Alle Gerichte ohne Weizen und Laktose. Fleisch kommt nur in einem Gericht vor. */
export const DISHES = {
  mahlzeitVorher: [porridge, dish('Gebratener Reis mit Ei', { reis: 90, ei: 2 * EGG, gemuese: 80 }), milchreis,
    dish('Hirsebrei mit Quark und Apfelmus', { hirse: 80, quark: 100, apfelmus: 100 }), dish('Kartoffeln mit Kräuterquark', { kartoffeln: 400, quark: 150 })],
  kleinVorher: [dish('Skyr mit Banane und Honig', { skyr: 120, banane: 120, honig: 10 }), dish('Bananenshake mit Sojadrink', { banane: 120, sojadrink: 300, hafer: 20 }),
    dish('Brot mit Ei', { brot: 80, ei: EGG }), dish('Reiswaffeln mit Quark und Honig', { reiswaffeln: 30, quark: 80, honig: 15 }), dish('Kleiner Haferbrei mit Banane', { hafer: 50, sojadrink: 200, banane: 60 })],
  rennen: [milchreis, porridge],
  langDanach: [tofuBowl, pasta, lachs, dal, chili, ofen, dish('Hähnchen mit Reis und Gemüse', { haehnchen: 120, reis: 90, gemuese: 200 }), curry, tempeh],
  danach: [pasta, quarkBowl, tofuBowl, curry, omelett, chili, tempeh, dal, ofen],
  kraftDanach: [quarkBowl, dish('Mais-Tortillas mit Bohnen und Ei', { tortilla: 100, bohnen: 120, ei: 2 * EGG }), dish('Linsensalat mit Ei', { berglinsen: 70, ei: 2 * EGG, gemuese: 150 }),
    dish('Skyr mit Banane und Kürbiskernen', { skyr: 230, banane: 120, kerne: 10 }), dish('Tofu-Rührei auf Brot', { tofu: 170, brot: 80, gemuese: 100 })],
  abendsDanach: [suppe, omelett, dal, quarkBowl, dish('Linsensuppe mit Kartoffeln', { linsen: 90, kartoffeln: 150, gemuese: 150 })],
} satisfies Record<string, Dish[]>;

/** Wechselt täglich durch, damit nicht immer dasselbe dasteht. */
export function pickDishes(pool: keyof typeof DISHES, date: string, n = 3): Dish[] {
  const l = DISHES[pool]; const start = Math.abs(diffDays('2026-01-01', date)) % l.length;
  return Array.from({ length: Math.min(n, l.length) }, (_, i) => l[(start + i) % l.length]);
}
