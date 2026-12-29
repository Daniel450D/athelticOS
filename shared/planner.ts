import { addDays, diffDays, monday, weekday } from './dates.ts';
import type { PlannedSession, PlanWeek, Phase, Profile, Race, RaceType, Session, Slot, Sport } from './types.ts';
import { clash } from './rebalance.ts';
import { buildSteps, softTitle } from './workouts.ts';

/** Belastung innerhalb eines Blocks: drei steigende Wochen, dann Erholung. */
export const CYCLE_FACTOR = { 1: 1, 2: 1.08, 3: 1.16, 4: 0.6 } as const;
/** Zuwachs von Block zu Block */
const BLOCK_GROWTH = 1.07;

interface RaceSpec { sport: Sport; taper: number; specific: number; build: number; runCap: number; rideCap: number; minutes: number }
export const RACE_SPEC: Record<RaceType, RaceSpec> = {
  sprint:  { sport: 'other', taper: 1, specific: 4, build: 6, runCap: 70, rideCap: 120, minutes: 85 },
  olympic: { sport: 'other', taper: 1, specific: 5, build: 7, runCap: 90, rideCap: 165, minutes: 165 },
  half:    { sport: 'other', taper: 2, specific: 6, build: 8, runCap: 120, rideCap: 240, minutes: 345 },
  full:    { sport: 'other', taper: 3, specific: 7, build: 10, runCap: 150, rideCap: 330, minutes: 720 },
  run5:    { sport: 'run', taper: 1, specific: 3, build: 5, runCap: 70, rideCap: 120, minutes: 28 },
  run10:   { sport: 'run', taper: 1, specific: 4, build: 6, runCap: 90, rideCap: 120, minutes: 55 },
  runhalf: { sport: 'run', taper: 1, specific: 5, build: 7, runCap: 120, rideCap: 150, minutes: 120 },
  marathon:{ sport: 'run', taper: 2, specific: 7, build: 8, runCap: 165, rideCap: 150, minutes: 250 },
  bike:    { sport: 'bike', taper: 1, specific: 4, build: 6, runCap: 75, rideCap: 270, minutes: 240 },
  swim:    { sport: 'swim', taper: 1, specific: 4, build: 6, runCap: 70, rideCap: 120, minutes: 60 },
};

const MAX_WEEKS = 60;
const DEFAULT_WEEKS = 12;

/** Baut das Wochengerüst ab dem Beginn des ersten 3+1-Blocks. */
export function buildWeeks(profile: Pick<Profile, 'hours_base' | 'hours_max' | 'cycle_start'>, races: Race[], today: string): PlanWeek[] {
  const start = monday(profile.cycle_start);
  const sorted = [...races].filter((r) => r.date >= start).sort((a, b) => a.date.localeCompare(b.date));
  const mains = sorted.filter((r) => r.priority === 'A');
  const last = sorted.at(-1);
  const minEnd = addDays(monday(today), 7 * DEFAULT_WEEKS);
  let end = last ? addDays(monday(last.date), 14) : minEnd;
  if (end < minEnd) end = minEnd;
  const count = Math.min(MAX_WEEKS, Math.ceil(diffDays(start, end) / 7));

  const weeks: PlanWeek[] = [];
  let pos = 0; // Position im 3+1-Rhythmus
  let block = 0;
  for (let i = 0; i < count; i++) {
    const ws = addDays(start, i * 7);
    const we = addDays(ws, 6);
    const inWeek = sorted.filter((r) => r.date >= ws && r.date <= we);
    const raceHere = inWeek.find((r) => r.priority === 'A') ?? inWeek.find((r) => r.priority === 'B') ?? inWeek[0] ?? null;
    const afterA = mains.some((r) => monday(r.date) === addDays(ws, -7));
    const target = mains.find((r) => r.date >= ws) ?? sorted.find((r) => r.date >= ws);
    const isMain = target ? target.priority === 'A' : false;
    const out = target ? diffDays(ws, monday(target.date)) / 7 : Infinity;
    const spec = target ? RACE_SPEC[target.type] : null;

    const base = Math.min(profile.hours_base * BLOCK_GROWTH ** block, profile.hours_max / CYCLE_FACTOR[3]);
    let phase: Phase; let cycle: PlanWeek['cycle']; let factor: number;

    if (raceHere?.priority === 'A') {
      phase = 'rennwoche'; cycle = 0; factor = 0.4; pos = 0;
    } else if (afterA) {
      phase = 'uebergang'; cycle = 4; factor = 0.45; pos = 0; block = Math.max(0, block - 1);
    } else if (spec && isMain && out <= spec.taper) {
      phase = 'tapering'; cycle = 0; factor = out === 1 ? 0.6 : 0.75;
    } else {
      cycle = (pos + 1) as 1 | 2 | 3 | 4;
      factor = CYCLE_FACTOR[cycle];
      pos++;
      if (pos === 4) { pos = 0; block++; }
      phase = !spec ? 'grundlage'
        : out <= spec.taper + spec.specific ? 'wettkampf'
        : out <= spec.taper + spec.specific + spec.build ? 'aufbau' : 'grundlage';
      if (raceHere?.priority === 'B') factor = Math.min(factor, 0.8);
    }
    weeks.push({ start: ws, phase, cycle, hours: Math.round(base * factor * 10) / 10, raceId: raceHere?.id ?? null });
  }
  return weeks;
}

const r5 = (n: number) => Math.round(n / 5) * 5;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Schon feststehende Einheit: erledigt, ausgelassen, verschoben oder vergangen. */
export type FixedSession = Pick<Session, 'key' | 'date' | 'slot' | 'intensity' | 'status'>;

/**
 * Verteilt die Einheiten auf die Tage.
 * Feste Regeln: Schwimmen bevorzugt Freitagabend, lange Ausfahrt und langer Lauf
 * am Wochenende, aktive Erholung immer am Tag nach dem langen Lauf, keine zwei
 * intensiven Einheiten nacheinander (außer lange Ausfahrt und langer Lauf am
 * Wochenende). Um feststehende Einheiten wird herumgeplant.
 */
export function buildSessions(
  profile: Pick<Profile, 'hours_base' | 'hours_max' | 'cycle_start' | 'level' | 'ftp' | 'hr_max'>,
  races: Race[], blocked: Set<string>, today: string, weeks = buildWeeks(profile, races, today), fixed: FixedSession[] = [], softUntil: string | null = null,
): PlannedSession[] {
  const out: PlannedSession[] = [];
  let recoveryDate: string | null = null;
  const fixedKeys = new Map(fixed.map((f) => [f.key, f]));
  const standing = fixed.filter((f) => f.status !== 'skipped');

  for (const [index, week] of weeks.entries()) {
    const days = Array.from({ length: 7 }, (_, d) => addDays(week.start, d));
    const used = new Map<string, Slot[]>();
    for (const f of standing) if (f.date >= week.start && f.date <= days[6]) used.set(f.date, [...(used.get(f.date) ?? []), f.slot]);
    const isFixed = (slot: Slot) => fixedKeys.has(`${week.start}:${slot}`);
    const current = days.includes(today);
    const racesHere = races.filter((r) => r.date >= week.start && r.date <= days[6]);
    const next = races.filter((r) => r.date >= week.start).sort((a, b) => a.date.localeCompare(b.date));
    const goal = next.find((r) => r.priority === 'A') ?? next[0];
    const spec = RACE_SPEC[goal?.type ?? 'olympic'];
    const minutes = week.hours * 60;
    const step = week.cycle === 0 || week.cycle === 4 ? 0 : week.cycle;

    const add = (date: string, slot: Slot, sport: Sport, title: string, min: number, intensity: PlannedSession['intensity']) => {
      used.set(date, [...(used.get(date) ?? []), slot]);
      out.push({
        key: slot === 'recovery' ? `${date}:recovery` : `${week.start}:${slot}`, date, slot, sport, title, minutes: min, intensity,
        steps: buildSteps({ slot, minutes: min, step: intensity === 2 && (slot === 'runq' || slot === 'bikeq') ? 0 : step, phase: week.phase, raceType: goal?.type ?? null, level: profile.level, ftp: profile.ftp, hrMax: profile.hr_max, variant: index }),
      });
    };
    const QUALITY: Slot[] = ['longrun', 'longride', 'bikeq', 'runq'];
    const raceDays = new Set(racesHere.map((r) => r.date));
    const dayBeforeRace = (d: string) => races.some((r) => r.priority !== 'C' && r.date === addDays(d, 1));
    /** Erster freier Tag aus der Wunschliste (0 = Montag). */
    const find = (prefs: number[], opts: { quality?: boolean; max?: number } = {}): string | null => {
      for (let load = 0; load < (opts.max ?? 2); load++) {
        for (const p of prefs) {
          const d = days[p]; const have = used.get(d) ?? [];
          if ((current && d < today) || blocked.has(d) || raceDays.has(d) || have.length > load || have.includes('recovery')) continue;
          if (opts.quality && (dayBeforeRace(d) || have.some((s) => QUALITY.includes(s)))) continue;
          return d;
        }
      }
      return null;
    };

    /** Wie find, aber ohne intensive Nachbartage. Geht das nicht auf, wird die Einheit locker. */
    const findSpaced = (prefs: number[], slot: Slot): { date: string; easy: boolean } | null => {
      const near = [...standing, ...out];
      const ok = prefs.filter((p) => !near.some((s) => clash({ slot, intensity: 4, date: days[p] }, s)));
      const d = find(ok, { quality: true });
      if (d) return { date: d, easy: false };
      const any = find(prefs, { quality: true });
      return any ? { date: any, easy: true } : null;
    };

    // Die aktive Erholung folgt dem langen Lauf, auch über die Wochengrenze.
    const placeRecovery = (d: string) => {
      if (blocked.has(d) || raceDays.has(d) || [...standing, ...out].some((s) => s.date === d && s.slot === 'recovery') || fixedKeys.has(`${d}:recovery`)) return;
      add(d, 'recovery', 'bike', 'Aktive Erholung', 30, 1);
    };
    if (recoveryDate && recoveryDate >= week.start && recoveryDate <= days[6]) placeRecovery(recoveryDate);
    recoveryDate = null;

    // --- Wettkampf in dieser Woche ---
    for (const r of racesHere) {
      if (fixedKeys.has(`race:${r.id}`)) continue;
      used.set(r.date, ['race']);
      out.push({
        key: `race:${r.id}`, date: r.date, slot: 'race', sport: RACE_SPEC[r.type].sport, title: r.name,
        minutes: RACE_SPEC[r.type].minutes, intensity: 5,
        steps: buildSteps({ slot: 'race', minutes: RACE_SPEC[r.type].minutes, step: 0, phase: week.phase, raceType: r.type, level: profile.level, ftp: profile.ftp, hrMax: profile.hr_max, variant: 0 }),
      });
    }
    const main = racesHere.find((r) => r.id === week.raceId);
    const important = main && main.priority !== 'C';

    if (week.phase === 'rennwoche' && main) {
      const rd = weekday(main.date);
      const free = (p: number, slot: Slot) => !isFixed(slot) && !(current && days[p] < today) && p >= 0 && p < rd && !used.has(days[p]) && !blocked.has(days[p]);
      const before = [rd - 1, rd - 2, rd - 3, rd - 4, rd - 5];
      if (free(before[0], 'opener')) add(days[before[0]], 'opener', 'run', 'Aktivierung', 20, 2);
      if (free(before[2], 'bikeq')) add(days[before[2]], 'bikeq', 'bike', 'Rad mit Antritten', 45, 3);
      if (free(before[3], 'swim')) add(days[before[3]], 'swim', 'swim', 'Schwimmen locker', 35, 2);
      if (free(before[4], 'runq')) add(days[before[4]], 'runq', 'run', 'Lauf im Renntempo', 35, 3);
      recoveryDate = addDays(main.date, 1);
      if (recoveryDate <= days[6]) { placeRecovery(recoveryDate); recoveryDate = null; }
      continue;
    }

    const easy = week.phase === 'uebergang' || week.cycle === 4;
    const strengthMin = easy ? 25 : 30 + 5 * step;
    const swimMin = clamp(r5(minutes * 0.13), 30, 75);
    let rideMin = clamp(r5(minutes * 0.31), 45, spec.rideCap);
    const runMin = clamp(r5(minutes * 0.19), 30, spec.runCap);
    const bikeQ = clamp(r5(minutes * 0.14), 35, 90);
    const runQ = clamp(r5(minutes * 0.12), 25, 70);

    // --- Wochenende: langer Lauf bevorzugt Sonntag, lange Ausfahrt Samstag ---
    let runDay: string | null = null;
    if (!(important && weekday(main!.date) >= 5)) {
      const kept = fixedKeys.get(`${week.start}:longrun`);
      runDay = kept ? (kept.status === 'skipped' ? null : kept.date) : find([6, 5], { quality: true, max: 1 });
      if (runDay) {
        if (!kept) add(runDay, 'longrun', 'run', easy ? 'Langer Lauf, verkürzt' : 'Langer Lauf', runMin, 2);
        recoveryDate = addDays(runDay, 1);
        if (recoveryDate <= days[6]) { placeRecovery(recoveryDate); }
      }
      let rideDay = isFixed('longride') ? null : find([5, 6], { quality: true, max: 1 });
      const indoor = !rideDay;
      if (!rideDay && !isFixed('longride')) { rideDay = findSpaced([3, 4, 2, 1], 'longride')?.date ?? null; rideMin = Math.min(rideMin, 90); }
      if (rideDay) {
        add(rideDay, 'longride', 'bike', indoor ? 'Ausfahrt, kompakt unter der Woche' : easy ? 'Ausfahrt, verkürzt' : 'Lange Ausfahrt', rideMin, 2);
        const tri = !goal || spec.sport === 'other';
        if (tri && !easy && !indoor && (week.phase === 'wettkampf' || (week.phase === 'aufbau' && week.cycle === 3)) && !isFixed('brick')) {
          add(rideDay, 'brick', 'run', 'Koppellauf', 10 + 5 * Math.max(1, step), 3);
        }
      }
    }
    if (important && !recoveryDate) recoveryDate = addDays(main!.date, 1);
    if (recoveryDate && recoveryDate <= days[6]) {
      if (!used.has(recoveryDate)) placeRecovery(recoveryDate);
      recoveryDate = null;
    }

    // --- Unter der Woche ---
    const spare = (d: string) => softUntil !== null && d <= softUntil;
    const swimDay = isFixed('swim') ? null : find([4, 2, 3, 1]);
    if (swimDay) add(swimDay, 'swim', 'swim', easy ? 'Schwimmen, Technik' : 'Schwimmen', swimMin, easy ? 2 : 3);
    const rq = isFixed('runq') ? null : easy ? { date: find([1, 2, 3], { quality: true }), easy } : findSpaced([1, 2, 3], 'runq');
    if (rq?.date && spare(rq.date)) rq.easy = true;
    if (rq?.date) add(rq.date, 'runq', 'run', rq.easy ? softTitle('runq') : week.phase === 'grundlage' ? 'Lauf mit Steigerungen' : 'Laufintervalle', runQ, rq.easy ? 2 : week.phase === 'grundlage' ? 3 : 4);
    const bq = isFixed('bikeq') ? null : easy ? { date: find([3, 2, 1], { quality: true }), easy } : findSpaced([3, 2, 1], 'bikeq');
    if (bq?.date && spare(bq.date)) bq.easy = true;
    if (bq?.date) add(bq.date, 'bikeq', 'bike', bq.easy ? softTitle('bikeq') : week.phase === 'grundlage' ? 'Rad, Tempo' : 'Rad, Schwelle', bikeQ, bq.easy ? 2 : week.phase === 'grundlage' ? 3 : 4);
    const s1 = isFixed('strength') ? null : find([2, 1, 3, 4]);
    if (s1) add(s1, 'strength', 'strength', 'Calisthenics', strengthMin, easy ? 2 : 3);
    if (week.hours >= 6 && !easy && week.phase !== 'tapering' && !isFixed('strength2')) {
      const s2 = find([1, 4, 3].filter((p) => !used.get(days[p])?.includes('strength')));
      if (s2) add(s2, 'strength2', 'strength', 'Rumpf und Stabilität', 20, 2);
    }
    if (week.hours >= 7.5 && !easy && !isFixed('easyrun')) {
      const er = find([2, 3, 4].filter((p) => !used.get(days[p])?.some((s) => s === 'runq')));
      if (er) add(er, 'easyrun', 'run', 'Lockerer Dauerlauf', clamp(r5(minutes * 0.08), 30, 50), 2);
    }
    if (week.hours >= 9 && !easy && !isFixed('swim2')) {
      const sw2 = find([1, 3, 2].filter((p) => !used.get(days[p])?.includes('swim')));
      if (sw2) add(sw2, 'swim2', 'swim', 'Schwimmtechnik', 40, 2);
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** Startumfang aus den letzten vier Wochen, gedeckelt gegen zu schnellen Einstieg. */
export function suggestBase(avgHours: number | null, hoursMax: number): number {
  const cap = hoursMax / CYCLE_FACTOR[3];
  const raw = avgHours && avgHours >= 1 ? avgHours * 1.05 : hoursMax * 0.65;
  return Math.round(clamp(raw, Math.min(3, cap), cap) * 10) / 10;
}
