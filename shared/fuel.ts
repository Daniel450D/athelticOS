import type { Session } from './types.ts';

export interface FuelTip { title: string; amount: string; ideas: string }
export interface Fuel { before: FuelTip; during: FuelTip | null; after: FuelTip }

const r5 = (n: number) => Math.round(n / 5) * 5;
const range = (kg: number | null, lo: number, hi: number, unit = 'g') =>
  kg ? `${r5(kg * lo)}–${r5(kg * hi)}\u00a0${unit}` : `${String(lo).replace('.', ',')}–${String(hi).replace('.', ',')} ${unit} pro kg Körpergewicht`;

/**
 * Richtwerte nach gängiger Sporternährung: 1–4 g Kohlenhydrate/kg vor langen
 * oder harten Einheiten, 30–60 g/h ab etwa 75–90 min, bis 90 g/h ab 2,5 h,
 * danach rund 0,3 g Eiweiß/kg.
 */
export function fuelFor(s: Pick<Session, 'slot' | 'sport' | 'minutes' | 'intensity'>, kg: number | null): Fuel {
  const long = s.minutes >= 90;
  const protein = range(kg, 0.25, 0.35, 'g');

  let before: FuelTip;
  if (s.slot === 'race') before = { title: '3 Stunden vor dem Start', amount: `${range(kg, 2, 3)} Kohlenhydrate`, ideas: 'Weißbrot mit Honig, Milchreis oder Haferbrei. Nur Bekanntes essen, wenig Fett und Ballaststoffe.' };
  else if (s.slot === 'recovery') before = { title: 'Vorher', amount: 'Kein Extra nötig', ideas: 'Normal essen und trinken. Ein Glas Wasser reicht.' };
  else if (long) before = { title: '2–3 Stunden vorher', amount: `${range(kg, 1.5, 2.5)} Kohlenhydrate`, ideas: 'Haferflocken mit Banane, Reis mit Ei oder Brot mit Honig. Dazu 400–600 ml trinken.' };
  else if (s.sport === 'swim') before = { title: '2 Stunden vorher', amount: `${range(kg, 0.7, 1.2)} Kohlenhydrate`, ideas: 'Leicht und mit wenig Fett: Brot mit Marmelade, Banane oder ein kleiner Teller Nudeln. So liegt im Wasser nichts schwer.' };
  else if (s.sport === 'strength') before = { title: '1–2 Stunden vorher', amount: `${range(kg, 0.4, 0.8)} Kohlenhydrate`, ideas: 'Banane, Reiswaffeln oder Joghurt mit Obst.' };
  else if (s.intensity >= 3) before = { title: '1–2 Stunden vorher', amount: `${range(kg, 0.8, 1.2)} Kohlenhydrate`, ideas: 'Toast mit Honig, Banane oder Grießbrei. Bei Intervallen besser nicht nüchtern starten.' };
  else before = { title: '1 Stunde vorher', amount: `${range(kg, 0.3, 0.6)} Kohlenhydrate`, ideas: 'Eine Banane oder ein Toast genügt.' };

  let during: FuelTip | null = null;
  if (s.minutes >= 150) during = { title: 'Unterwegs', amount: '60–90 g Kohlenhydrate pro Stunde', ideas: 'Glukose und Fruktose mischen: Iso, Gels, Riegel. Dazu 500–750 ml pro Stunde mit Natrium. Die Menge im Training üben.' };
  else if (s.minutes >= 75) during = { title: 'Unterwegs', amount: '30–60 g Kohlenhydrate pro Stunde', ideas: 'Eine Flasche Iso und ein Gel oder eine Banane. Etwa 500 ml pro Stunde trinken.' };

  let after: FuelTip;
  if (s.slot === 'recovery') after = { title: 'Danach', amount: `${protein} Eiweiß in der nächsten Mahlzeit`, ideas: 'Viel Gemüse, Hülsenfrüchte, Fisch oder Quark. Heute wird repariert.' };
  else if (s.sport === 'strength') after = { title: 'In den nächsten 2 Stunden', amount: `${range(kg, 0.3, 0.4)} Eiweiß`, ideas: 'Magerquark mit Beeren, Rührei auf Brot oder Linsen mit Reis.' };
  else if (long || s.slot === 'race') after = { title: 'Innerhalb von 60 Minuten', amount: `${range(kg, 1, 1.2)} Kohlenhydrate und ${protein} Eiweiß`, ideas: 'Reis mit Hähnchen oder Tofu, Kartoffeln mit Quark. Pro verlorenem Kilo etwa 1,25–1,5 l trinken.' };
  else if (s.sport === 'swim') after = { title: 'Nach dem Schwimmen', amount: `${range(kg, 0.5, 0.8)} Kohlenhydrate und ${protein} Eiweiß`, ideas: 'Abends etwas Warmes: Omelett mit Brot, Linsensuppe oder Quark mit Haferflocken. Eiweiß vor dem Schlafen hilft der Erholung.' };
  else after = { title: 'In den nächsten 2 Stunden', amount: `${range(kg, 0.5, 1)} Kohlenhydrate und ${protein} Eiweiß`, ideas: 'Joghurt mit Müsli, Nudeln mit Linsenbolognese oder ein belegtes Brot mit Ei.' };

  return { before, during, after };
}
