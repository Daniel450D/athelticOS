import type { Gait } from './gait.ts';
import type { Kitchen } from './kitchen.ts';
export type Sport = 'swim' | 'bike' | 'run' | 'strength' | 'other';
export type PlanSport = Exclude<Sport, 'other'>;
export type Level = 'einstieg' | 'fortgeschritten' | 'erfahren';

/** Vorgabe für einen Wochentag: nur diese Sportart, trainingsfrei oder nichts Besonderes */
export type DayRule = PlanSport | 'off' | null;

/** Fester Termin, der jede Woche stattfindet und als Belastung zählt */
export interface Routine { day: number; label: string; time: string; minutes: number }
/** Schichtart mit Beginn und Ende; ohne Zeiten ist der Tag frei */
/** Dienst an einem Tag. Ohne Zeiten steht der Tag als frei auf dem Dienstplan. */
export interface Shift { date: string; start: string | null; end: string | null }

export interface Profile {
  id: string;
  name: string;
  /** Fassung des Profilfotos, null ohne Foto */
  photo: string | null;
  birth_year: number | null;
  height_cm: number | null;
  target_weight: number | null;
  level: Level;
  /** Wochenstunden, die im Höhepunkt der Belastung nicht überschritten werden */
  hours_max: number;
  /** Umfang der ersten Belastungswoche; Ausgangspunkt der Steigerung */
  hours_base: number;
  /** Montag, an dem der erste 3+1-Block begonnen hat */
  cycle_start: string;
  hr_max: number | null;
  ftp: number | null;
  calendar_url: string | null;
  /** Sieben Einträge, Montag bis Sonntag */
  day_rules: DayRule[];
  routines: Routine[];
}

export type RaceType =
  | 'sprint' | 'olympic' | 'half' | 'full'
  | 'run5' | 'run10' | 'runhalf' | 'marathon' | 'run' | 'bike' | 'swim';
export type Priority = 'A' | 'B' | 'C';

export interface Race {
  id: string; profile_id: string; name: string; date: string;
  type: RaceType; priority: Priority; location: string | null; goal: string | null;
  /** Strecke und Höhenmeter, nur bei freier Laufstrecke und Radevents */
  km: number | null; climb: number | null;
}

export type Slot =
  | 'longrun' | 'longride' | 'recovery' | 'swim' | 'swim2' | 'bikeq' | 'runq'
  | 'strength' | 'strength2' | 'easyrun' | 'brick' | 'race' | 'opener' | 'routine';

/** Zielbereich in Prozent von Maximalpuls oder FTP */
export type Target = ['hr' | 'ftp', number, number];
/** Maschinenlesbarer Teil eines Schritts, für Uhr und Zwift */
export interface Work {
  kind: 'warmup' | 'active' | 'interval' | 'cooldown'; sec: number; target: Target;
  reps?: number; rest?: { sec: number; target: Target };
}
export interface Step { label: string; detail: string; work?: Work[] }
/** Gefühl nach dem Training: 1 leicht, 2 passend, 3 hart, 4 zu viel */
export type Feel = 1 | 2 | 3 | 4;

export interface Session {
  id: string; profile_id: string;
  /** Eindeutiger Platz im Plan, z. B. 2027-01-04:longrun */
  key: string;
  date: string; slot: Slot; sport: Sport; title: string;
  minutes: number; intensity: 1 | 2 | 3 | 4 | 5; steps: Step[];
  status: 'planned' | 'done' | 'skipped';
  moved: 0 | 1; activity_id: string | null; feel: Feel | null;
}
export type PlannedSession = Omit<Session, 'id' | 'profile_id' | 'status' | 'moved' | 'activity_id' | 'feel'>;

export type Phase = 'grundlage' | 'aufbau' | 'wettkampf' | 'tapering' | 'rennwoche' | 'uebergang';
export interface PlanWeek {
  start: string; phase: Phase;
  /** 1–3 Belastung, 4 Erholung, 0 = Tapering/Rennwoche außerhalb des Rhythmus */
  cycle: 0 | 1 | 2 | 3 | 4;
  hours: number; raceId: string | null;
}

export interface Activity {
  id: string; profile_id: string; source: 'garmin' | 'zwift' | 'datei';
  date: string; start: string; sport: Sport; type: string; name: string;
  seconds: number; meters: number | null; hr_avg: number | null; hr_max: number | null;
  power_avg: number | null; power_norm: number | null; elevation: number | null; calories: number | null;
}
export type ActivityInput = Omit<Activity, 'profile_id'>;

export interface Weight { date: string; kg: number; source: 'manuell' | 'garmin' }

/** Sperrzeit: von Hand eingetragen oder aus dem Kalender */
export interface Block { id: string; date: string; label: string; source: 'manuell' | 'kalender' }

export interface Connection {
  provider: 'garmin'; status: 'ok' | 'error' | 'syncing';
  last_sync: string | null; message: string | null;
}

/** Verbindung zu Intervals.icu, das den Plan an Garmin und Zwift weiterreicht */
export interface Link { status: 'ok' | 'error'; last_sync: string | null; message: string | null; sent: number }

/** Was der Plan aus den letzten Trainings ableitet */
export interface Adaptation {
  /** Umfang dieser Woche gegenüber dem Grundplan */
  factor: number;
  /** Bis zu diesem Tag werden Intervalle zu lockeren Einheiten */
  softUntil: string | null;
  notes: string[];
}

export interface ProfileData {
  kitchen: Kitchen;
  profile: Profile; races: Race[]; sessions: Session[]; weeks: PlanWeek[];
  activities: Activity[]; weights: Weight[]; blocks: Block[]; shifts: Shift[];
  /** Laufstil-Analysen, neueste zuerst */
  gaits: Gait[];
  connection: Connection | null; intervals: Link | null; adaptation: Adaptation; calendar_synced: string | null;
}
export interface ProfileSummary {
  profile: Profile; week_seconds: number; week_planned_minutes: number;
  last_activity: Activity | null; next_race: Race | null; weight: Weight | null; today: Session[];
}

export const SPORTS: PlanSport[] = ['swim', 'bike', 'strength', 'run'];
/** Passt die Sportart zur Vorgabe für diesen Tag (0 = Montag)? */
export const dayAllows = (rules: DayRule[] | undefined, day: number, sport: Sport) => !rules?.[day] || rules[day] === sport;

export const SPORT_NAME: Record<Sport, string> = {
  swim: 'Schwimmen', bike: 'Radfahren', run: 'Laufen', strength: 'Athletik', other: 'Sonstiges',
};
export const PHASE_NAME: Record<Phase, string> = {
  grundlage: 'Grundlage', aufbau: 'Aufbau', wettkampf: 'Wettkampfspezifisch',
  tapering: 'Tapering', rennwoche: 'Rennwoche', uebergang: 'Regeneration',
};
export const RACE_NAME: Record<RaceType, string> = {
  sprint: 'Sprintdistanz', olympic: 'Olympische Distanz', half: 'Mitteldistanz (70.3)', full: 'Langdistanz',
  run5: '5-km-Lauf', run10: '10-km-Lauf', runhalf: 'Halbmarathon', marathon: 'Marathon',
  run: 'Laufevent', bike: 'Radevent', swim: 'Freiwasserschwimmen',
};
export const RACE_DIST: Record<RaceType, string> = {
  sprint: '0,75 / 20 / 5 km', olympic: '1,5 / 40 / 10 km', half: '1,9 / 90 / 21,1 km', full: '3,8 / 180 / 42,2 km',
  run5: '5 km', run10: '10 km', runhalf: '21,1 km', marathon: '42,2 km', run: 'Eigene Strecke', bike: 'Radstrecke', swim: 'Schwimmstrecke',
};
export type RaceGroup = 'tri' | 'run' | 'bike' | 'swim';
export const RACE_GROUP: Record<RaceGroup, { name: string; types: RaceType[] }> = {
  tri: { name: 'Triathlon', types: ['olympic', 'sprint', 'half', 'full'] },
  run: { name: 'Laufen', types: ['run10', 'run5', 'runhalf', 'marathon', 'run'] },
  bike: { name: 'Rad', types: ['bike'] },
  swim: { name: 'Schwimmen', types: ['swim'] },
};
export const groupOf = (t: RaceType) => (Object.keys(RACE_GROUP) as RaceGroup[]).find((g) => RACE_GROUP[g].types.includes(t))!;
export const raceDist = (r: Pick<Race, 'type' | 'km' | 'climb'>) =>
  r.km ? `${r.km.toLocaleString('de-DE')} km${r.climb ? `, ${r.climb.toLocaleString('de-DE')} hm` : ''}` : RACE_DIST[r.type];

export const ruleText = (r: DayRule) => (r === null ? 'Alles möglich' : r === 'off' ? 'Trainingsfrei' : `Nur ${SPORT_NAME[r]}`);
