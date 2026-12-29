import { addDays, monday } from './dates.ts';
import { load } from './metrics.ts';
import type { Activity, Adaptation, Feel, PlanWeek, Profile, Session } from './types.ts';

/** Erwartete Anstrengung je Intensitätsstufe, 1 = Schwelle */
const EFFORT = { 1: 0.55, 2: 0.7, 3: 0.78, 4: 0.85, 5: 0.92 } as const;
const plannedLoad = (s: Pick<Session, 'minutes' | 'intensity'>) => (s.minutes / 60) * EFFORT[s.intensity] ** 2 * 100;

export const FEELS: [Feel, string][] = [[1, 'Leicht'], [2, 'Passend'], [3, 'Hart'], [4, 'Zu viel']];
export const NO_ADAPTATION: Adaptation = { factor: 1, softUntil: null, notes: [] };

type S = Pick<Session, 'date' | 'slot' | 'title' | 'minutes' | 'intensity' | 'status' | 'activity_id' | 'feel'>;
type P = Pick<Profile, 'cycle_start' | 'ftp' | 'hr_max'>;

/** Wie stark eine erledigte Einheit über dem Soll lag: 0 = im Rahmen, 2 = deutlich. */
export function strain(s: S, a: Activity | undefined, p: P): 0 | 1 | 2 {
  if (s.status !== 'done' || s.slot === 'race') return 0;
  if (s.feel === 4) return 2;
  // Das eigene Gefühl zählt mehr als die Uhr.
  if (s.feel === 1 || s.feel === 2) return 0;
  if (a) {
    const want = plannedLoad(s); const got = load(a, p);
    if (got > want * 1.5 && got - want > 30) return 2;
  }
  return s.feel === 3 && s.intensity <= 2 ? 1 : 0;
}

/**
 * Vergleicht Plan und Wirklichkeit.
 * Umfang: Maßstab sind die letzten zwei abgeschlossenen Belastungswochen. Verpasstes
 * wird nicht nachgeholt, der Plan setzt stattdessen dort an, wo man wirklich steht.
 * Härte: War eine der letzten Einheiten zu viel, werden Intervalle kurz locker.
 */
export function adapt(sessions: S[], acts: Activity[], weeks: PlanWeek[], p: P, today: string, connected: boolean): Adaptation {
  const own = sessions.filter((s) => s.date >= p.cycle_start && s.date <= today && s.slot !== 'race');
  const since = acts.filter((a) => a.date >= p.cycle_start && a.date <= today);
  const byId = new Map(acts.map((a) => [a.id, a]));
  const notes: string[] = [];

  let factor = 1;
  const cur = monday(today);
  const past = weeks.filter((w) => w.start >= p.cycle_start && w.start >= addDays(cur, -21) && w.start < cur && w.cycle >= 1 && w.cycle <= 3).slice(-2);
  // Ohne Verbindung und ohne Haken wissen wir nichts und ändern deshalb nichts.
  if (past.length && (connected || since.length > 0 || own.some((s) => s.status === 'done'))) {
    const shares = past.flatMap((w) => {
      const end = addDays(w.start, 6);
      const plan = own.filter((s) => s.date >= w.start && s.date <= end);
      const want = plan.reduce((t, s) => t + s.minutes, 0);
      if (!want) return [];
      const ticked = plan.filter((s) => s.status === 'done').reduce((t, s) => t + s.minutes, 0);
      const real = since.filter((a) => a.sport !== 'other' && a.date >= w.start && a.date <= end).reduce((t, a) => t + a.seconds / 60, 0);
      return [Math.min(1, Math.max(ticked, real) / want)];
    });
    const share = shares.length ? shares.reduce((t, x) => t + x, 0) / shares.length : 1;
    if (share < 0.8) {
      factor = Math.max(0.7, 0.5 + share / 2);
      notes.push(`Zuletzt hast du ${Math.round(share * 100)} % des geplanten Umfangs geschafft. Verpasstes musst du nicht nachholen.`);
    }
  }

  const strains = own.filter((s) => s.date >= addDays(today, -10)).map((s) => ({ s, n: strain(s, byId.get(s.activity_id ?? ''), p) })).filter((x) => x.n > 0)
    .sort((a, b) => a.s.date.localeCompare(b.s.date));
  const recent = strains.filter((x) => x.s.date >= addDays(today, -3));
  let softUntil: string | null = null;
  if (recent.reduce((t, x) => t + x.n, 0) >= 2) {
    const last = recent.at(-1)!.s;
    softUntil = addDays(last.date, 3);
    notes.push(`„${last.title}“ war fordernder als geplant. Intervalle in den drei Tagen danach werden deshalb locker.`);
  }
  if (strains.reduce((t, x) => t + x.n, 0) >= 4) {
    factor = Math.min(factor, 0.85);
    notes.push('Mehrere Einheiten waren zuletzt zu fordernd. Der Umfang sinkt vorübergehend.');
  }

  // Mehr gibt es nur, wenn alles geklappt hat und sich leicht anfühlt.
  const felt = own.filter((s) => s.status === 'done' && s.feel && s.date >= addDays(today, -14));
  if (factor === 1 && !strains.length && past.length && felt.length >= 4 && felt.filter((s) => s.feel === 1).length / felt.length >= 0.75) {
    factor = 1.05;
    notes.push('Die letzten Einheiten fielen dir leicht. Der Umfang steigt um bis zu 5 %.');
  }
  return { factor, softUntil, notes };
}

/** Wirkt voll in dieser Woche und halb in der nächsten. Erholung und Tapering bleiben, wie sie sind. */
export function adaptWeeks(weeks: PlanWeek[], a: Adaptation, today: string, hoursMax: number): PlanWeek[] {
  if (a.factor === 1) return weeks;
  const cur = monday(today); const next = addDays(cur, 7);
  return weeks.map((w) => {
    const f = w.start === cur ? a.factor : w.start === next ? (1 + a.factor) / 2 : 1;
    return f === 1 || w.cycle === 0 || w.cycle === 4 ? w : { ...w, hours: Math.min(hoursMax, Math.round(w.hours * f * 10) / 10) };
  });
}
