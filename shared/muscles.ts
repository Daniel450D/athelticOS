import type { Activity, PlanSport } from './types.ts';

export type Muscle = 'schultern' | 'brust' | 'bauch' | 'seite' | 'arme' | 'oberschenkel' | 'waden' | 'nacken' | 'ruecken' | 'kreuz' | 'gesaess' | 'beinbeuger';
export const MUSCLE_NAME: Record<Muscle, string> = {
  schultern: 'Schultern', brust: 'Brust', bauch: 'Bauch', seite: 'Seitlicher Rumpf', arme: 'Arme', oberschenkel: 'Oberschenkel', waden: 'Waden',
  nacken: 'Nacken', ruecken: 'Rücken', kreuz: 'Unterer Rücken', gesaess: 'Gesäß', beinbeuger: 'Beinbeuger',
};
export const LEVELS = [
  { name: 'nicht belastet', color: '#6f9be0' }, { name: 'wenig', color: '#ffd275' }, { name: 'mittel', color: '#ff8c5a' }, { name: 'viel', color: '#ff3d78' },
] as const;

/** Grober Anteil jeder Muskelgruppe an einer Stunde Training. Schätzung, keine Messung. */
const SHARE: Record<PlanSport, Partial<Record<Muscle, number>>> = {
  swim: { ruecken: 1, schultern: 1, arme: 0.8, brust: 0.5, bauch: 0.5, nacken: 0.5, seite: 0.4, kreuz: 0.3 },
  bike: { oberschenkel: 1, gesaess: 0.8, beinbeuger: 0.5, waden: 0.5, kreuz: 0.3 },
  run: { waden: 1, oberschenkel: 0.8, beinbeuger: 0.8, gesaess: 0.7, bauch: 0.3, seite: 0.2 },
  strength: { brust: 1, ruecken: 1, bauch: 1, schultern: 0.8, arme: 0.8, seite: 0.8, oberschenkel: 0.6, gesaess: 0.6, nacken: 0.6, kreuz: 0.5, waden: 0.4, beinbeuger: 0.3 },
};

export function muscleHours(acts: Pick<Activity, 'sport' | 'seconds' | 'date'>[], from: string): Record<Muscle, number> {
  const out = Object.fromEntries(Object.keys(MUSCLE_NAME).map((m) => [m, 0])) as Record<Muscle, number>;
  for (const a of acts) {
    if (a.date < from || a.sport === 'other') continue;
    for (const [m, w] of Object.entries(SHARE[a.sport])) out[m as Muscle] += (a.seconds / 3600) * w!;
  }
  return out;
}
export const muscleLevel = (h: number): 0 | 1 | 2 | 3 => (h <= 0.2 ? 0 : h < 3 ? 1 : h < 8 ? 2 : 3);
export const muscleLevels = (h: Record<Muscle, number>) => Object.fromEntries(Object.entries(h).map(([m, v]) => [m, muscleLevel(v)])) as Record<Muscle, 0 | 1 | 2 | 3>;
