import { addDays, diffDays, monday, todayIn } from './dates.ts';
import type { Activity, PlanSport, Profile, Sport } from './types.ts';

export const bmi = (kg: number, cm: number) => kg / (cm / 100) ** 2;

export const isAdult = (birthYear: number | null, today = todayIn()) =>
  birthYear === null || +today.slice(0, 4) - birthYear >= 19;

export function bmiLabel(v: number): string {
  if (v < 18.5) return 'Untergewicht';
  if (v < 25) return 'Normalgewicht';
  if (v < 30) return 'Übergewicht';
  return 'Adipositas';
}

const DEFAULT_IF: Record<Sport, number> = { swim: 0.72, bike: 0.68, run: 0.74, strength: 0.55, other: 0.5 };

/** Belastungspunkte: 100 entsprechen einer Stunde an der Schwelle. Leistung vor Puls vor Dauer. */
export function load(a: Pick<Activity, 'sport' | 'seconds' | 'power_norm' | 'power_avg' | 'hr_avg'>, p: Pick<Profile, 'ftp' | 'hr_max'>): number {
  const h = a.seconds / 3600;
  const pw = a.power_norm ?? a.power_avg;
  let f = DEFAULT_IF[a.sport];
  if (a.sport === 'bike' && pw && p.ftp) f = pw / p.ftp;
  else if (a.hr_avg && p.hr_max) f = a.hr_avg / (p.hr_max * 0.89);
  return h * Math.min(1.2, Math.max(0.3, f)) ** 2 * 100;
}

export interface FormDay { date: string; fitness: number; fatigue: number; form: number }

/** Fitness (42 Tage), Ermüdung (7 Tage) und Form als gleitende Mittel. */
export function formCurve(acts: Activity[], p: Profile, today: string, days: number): FormDay[] {
  if (!acts.length) return [];
  const byDay = new Map<string, number>();
  let first = today;
  for (const a of acts) { byDay.set(a.date, (byDay.get(a.date) ?? 0) + load(a, p)); if (a.date < first) first = a.date; }
  let ctl = 0; let atl = 0; const out: FormDay[] = [];
  const n = diffDays(first, today);
  for (let i = 0; i <= n; i++) {
    const d = addDays(first, i); const l = byDay.get(d) ?? 0; const form = ctl - atl;
    ctl += (l - ctl) / 42; atl += (l - atl) / 7;
    if (n - i < days) out.push({ date: d, fitness: ctl, fatigue: atl, form });
  }
  return out;
}

export interface WeekVolume { start: string; hours: Record<PlanSport, number>; total: number }
export function weeklyVolume(acts: Activity[], today: string, weeks: number): WeekVolume[] {
  const cur = monday(today);
  const rows = Array.from({ length: weeks }, (_, i): WeekVolume => ({
    start: addDays(cur, -7 * (weeks - 1 - i)), hours: { swim: 0, bike: 0, strength: 0, run: 0 }, total: 0,
  }));
  const idx = new Map(rows.map((r) => [r.start, r]));
  for (const a of acts) {
    const r = idx.get(monday(a.date));
    if (!r || a.sport === 'other') continue;
    r.hours[a.sport] += a.seconds / 3600; r.total += a.seconds / 3600;
  }
  return rows;
}

export function insights(acts: Activity[], p: Profile, today: string): string[] {
  const vol = weeklyVolume(acts, today, 9).slice(0, 8);
  const active = vol.filter((v) => v.total > 0);
  if (active.length < 2) return [];
  const out: string[] = [];
  const last = vol.slice(-4).reduce((s, v) => s + v.total, 0) / 4;
  const prev = vol.slice(0, 4).reduce((s, v) => s + v.total, 0) / 4;
  const f = (n: number) => n.toFixed(1).replace('.', ',');
  if (prev > 0) {
    const ch = Math.round((last / prev - 1) * 100);
    out.push(Math.abs(ch) < 8 ? `Dein Umfang ist stabil bei rund ${f(last)} Stunden pro Woche.`
      : `Dein Umfang ${ch > 0 ? 'stieg' : 'sank'} in den letzten vier Wochen um ${Math.abs(ch)} % auf ${f(last)} Stunden pro Woche.${ch > 30 ? ' Das ist ein schneller Anstieg, achte auf die Erholungswoche.' : ''}`);
  }
  const sum = (s: PlanSport) => vol.slice(-4).reduce((t, v) => t + v.hours[s], 0);
  const names = { swim: 'Schwimmen', bike: 'Radfahren', run: 'Laufen', strength: 'Athletik' };
  const missing = (['swim', 'bike', 'run', 'strength'] as const).filter((s) => sum(s) === 0);
  if (missing.length && missing.length < 4) out.push(`In den letzten vier Wochen fehlt: ${missing.map((m) => names[m]).join(', ')}.`);
  const curve = formCurve(acts, p, today, 1).at(-1);
  if (curve && curve.fitness > 5) {
    const r = curve.form / curve.fitness;
    out.push(r < -0.35 ? 'Die Ermüdung liegt deutlich über deiner Fitness. Plane ruhige Tage ein.'
      : r > 0.2 ? 'Du bist frisch. Ein guter Zeitpunkt für einen Wettkampf oder den nächsten Belastungsblock.'
      : 'Belastung und Erholung sind im Gleichgewicht.');
  }
  return out;
}

export const fmtDuration = (sec: number) => {
  const m = Math.round(sec / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')} h`;
};
export const fmtNum = (n: number, digits = 1) => n.toLocaleString('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** Form als Wert von 0 bis 100: 70 heißt, Belastung und Erholung halten sich die Waage. */
export const formScore = (d: FormDay) => Math.round(Math.min(100, Math.max(5, 70 + (100 * d.form) / Math.max(d.fitness, 10))));
export const formText = (s: number): [string, string] =>
  s >= 90 ? ['Du bist frisch.', 'Ein guter Zeitpunkt für einen Wettkampf oder den nächsten Belastungsblock.'] : s >= 50 ? ['Im Gleichgewicht.', 'Trainiere weiter nach Plan.']
    : s >= 35 ? ['Die Belastung wirkt.', 'Heute nichts obendrauf.'] : ['Du bist müde.', 'Plane ruhige Tage ein.'];
