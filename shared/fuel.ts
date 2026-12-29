import { pickDishes, type Dish, type Pool } from './dishes.ts';
import type { Session } from './types.ts';

export interface FuelTip { title: string; amount: string; ideas: string; dishes?: Dish[] }
export interface Fuel { before: FuelTip; during: FuelTip | null; after: FuelTip }

type Load = Pick<Session, 'slot' | 'sport' | 'minutes' | 'intensity'>;
/** Welche Gerichte zu einer Einheit passen. Vor aktiver Erholung braucht es nichts Eigenes. */
export function poolsFor(s: Load): { before: Pool | null; after: Pool } {
  const long = s.minutes >= 90;
  return {
    before: s.slot === 'race' ? 'rennen' : s.slot === 'recovery' ? null : long ? 'mahlzeitVorher' : 'kleinVorher',
    after: s.slot === 'recovery' ? 'danach' : s.sport === 'strength' ? 'kraftDanach' : long || s.slot === 'race' ? 'langDanach' : s.sport === 'swim' ? 'abendsDanach' : 'danach',
  };
}

const r5 = (n: number) => Math.round(n / 5) * 5;
const range = (kg: number | null, lo: number, hi: number, unit = 'g') =>
  kg ? `${r5(kg * lo)}–${r5(kg * hi)}\u00a0${unit}` : `${String(lo).replace('.', ',')}–${String(hi).replace('.', ',')} ${unit} pro kg Körpergewicht`;

/**
 * Richtwerte nach gängiger Sporternährung: 1–4 g Kohlenhydrate/kg vor langen
 * oder harten Einheiten, 30–60 g/h ab etwa 75–90 min, bis 90 g/h ab 2,5 h,
 * danach rund 0,3 g Eiweiß/kg.
 */
export function fuelFor(s: Pick<Session, 'slot' | 'sport' | 'minutes' | 'intensity' | 'date'>, kg: number | null): Fuel {
  const long = s.minutes >= 90;
  const pools = poolsFor(s); const ideasBefore = pools.before ? pickDishes(pools.before, s.date) : undefined; const ideasAfter = pickDishes(pools.after, s.date);
  const protein = range(kg, 0.25, 0.35, 'g');

  let before: FuelTip;
  if (s.slot === 'race') before = { title: '3 Stunden vor dem Start', amount: `${range(kg, 2, 3)} Kohlenhydrate`, ideas: 'Nur Bekanntes essen, mit wenig Fett und Ballaststoffen. Eiweiß ist hier zweitrangig.', dishes: ideasBefore };
  else if (s.slot === 'recovery') before = { title: 'Vorher', amount: 'Kein Extra nötig', ideas: 'Normal essen und trinken. Ein Glas Wasser reicht.' };
  else if (long) before = { title: '2–3 Stunden vorher', amount: `${range(kg, 1.5, 2.5)} Kohlenhydrate und 15–25 g Eiweiß`, ideas: 'Dazu 400–600 ml trinken.', dishes: ideasBefore };
  else if (s.sport === 'swim') before = { title: '2 Stunden vorher', amount: `${range(kg, 0.7, 1.2)} Kohlenhydrate und 10–15 g Eiweiß`, ideas: 'Leicht und mit wenig Fett, damit im Wasser nichts schwer liegt.', dishes: ideasBefore };
  else if (s.sport === 'strength') before = { title: '1–2 Stunden vorher', amount: `${range(kg, 0.4, 0.8)} Kohlenhydrate und 10–15 g Eiweiß`, ideas: 'Eine kleine Portion reicht.', dishes: ideasBefore };
  else if (s.intensity >= 3) before = { title: '1–2 Stunden vorher', amount: `${range(kg, 0.8, 1.2)} Kohlenhydrate und 10–15 g Eiweiß`, ideas: 'Bei Intervallen besser nicht nüchtern starten.', dishes: ideasBefore };
  else before = { title: '1 Stunde vorher', amount: `${range(kg, 0.3, 0.6)} Kohlenhydrate`, ideas: 'Eine Banane genügt. Mit mehr Hunger und Zeit passt etwas Kleines mit Eiweiß.', dishes: ideasBefore };

  let during: FuelTip | null = null;
  if (s.minutes >= 150) during = { title: 'Unterwegs', amount: '60–90 g Kohlenhydrate pro Stunde', ideas: 'Glukose und Fruktose mischen: Iso, Gels, Riegel. Dazu 500–750 ml pro Stunde mit Natrium. Die Menge im Training üben.' };
  else if (s.minutes >= 75) during = { title: 'Unterwegs', amount: '30–60 g Kohlenhydrate pro Stunde', ideas: 'Eine Flasche Iso und ein Gel oder eine Banane. Etwa 500 ml pro Stunde trinken.' };

  let after: FuelTip;
  if (s.slot === 'recovery') after = { title: 'Danach', amount: `${protein} Eiweiß in der nächsten Mahlzeit`, ideas: 'Dazu viel Gemüse. Heute wird repariert.', dishes: ideasAfter };
  else if (s.sport === 'strength') after = { title: 'In den nächsten 2 Stunden', amount: `${range(kg, 0.3, 0.4)} Eiweiß`, ideas: 'Verteile Eiweiß auch über den restlichen Tag.', dishes: ideasAfter };
  else if (long || s.slot === 'race') after = { title: 'Innerhalb von 60 Minuten', amount: `${range(kg, 1, 1.2)} Kohlenhydrate und ${protein} Eiweiß`, ideas: 'Pro verlorenem Kilo etwa 1,25–1,5 l trinken.', dishes: ideasAfter };
  else if (s.sport === 'swim') after = { title: 'Nach dem Schwimmen', amount: `${range(kg, 0.5, 0.8)} Kohlenhydrate und ${protein} Eiweiß`, ideas: 'Eiweiß vor dem Schlafen hilft der Erholung.', dishes: ideasAfter };
  else after = { title: 'In den nächsten 2 Stunden', amount: `${range(kg, 0.5, 1)} Kohlenhydrate und ${protein} Eiweiß`, ideas: 'Eine normale Mahlzeit mit Eiweiß und Kohlenhydraten genügt.', dishes: ideasAfter };

  return { before, during, after };
}
