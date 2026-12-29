import type { Session, Target, Work } from './types.ts';

/** Einheiten, die an Uhr und Zwift gehen. Schwimmen fehlt bewusst: Garmin erhält Pausen dort als Strecke. */
const SENT = ['longrun', 'longride', 'bikeq', 'runq', 'easyrun', 'brick', 'opener'];
export const isSendable = (s: Pick<Session, 'slot' | 'sport'>) => SENT.includes(s.slot) && (s.sport === 'run' || s.sport === 'bike');

const time = (sec: number) => `${sec >= 60 ? `${Math.floor(sec / 60)}m` : ''}${sec % 60 ? `${sec % 60}s` : ''}`;
const zone = (t: Target, ftp: number | null) =>
  t[0] === 'hr' ? `${t[1]}-${t[2]}% HR` : ftp ? `${Math.round((ftp * t[1]) / 100)}-${Math.round((ftp * t[2]) / 100)}w` : `${t[1]}-${t[2]}%`;

/** Einheit in der Textschreibweise von Intervals.icu. "m" heißt dort Minuten. */
export function workoutText(work: Work[], ftp: number | null): string {
  const line = (sec: number, t: Target, kind: string) => `- ${time(sec)} ${zone(t, ftp)} intensity=${kind}`;
  return work.map((w) => {
    const first = line(w.sec, w.target, w.kind);
    return w.reps ? [`${w.reps}x`, first, ...(w.rest ? [line(w.rest.sec, w.rest.target, 'recovery')] : [])].join('\n') : first;
  }).join('\n\n');
}

export const workSeconds = (work: Work[]) => work.reduce((t, w) => t + (w.reps ?? 1) * (w.sec + (w.rest?.sec ?? 0)), 0);

export interface IcuEvent {
  category: 'WORKOUT'; type: 'Run' | 'Ride'; start_date_local: string; name: string;
  description: string; moving_time: number; target: 'HR' | 'POWER'; external_id: string;
}
export function toEvent(s: Pick<Session, 'key' | 'date' | 'slot' | 'sport' | 'title' | 'minutes' | 'steps' | 'profile_id'>, ftp: number | null): IcuEvent | null {
  if (!isSendable(s)) return null;
  const run = s.sport === 'run';
  const work = s.steps.flatMap((x) => x.work ?? []);
  // Vor dieser Funktion angelegte Einheiten haben noch keine Struktur.
  const list: Work[] = work.length ? work : [{ kind: 'active', sec: s.minutes * 60, target: run ? ['hr', 65, 78] : ['ftp', 60, 72] }];
  return {
    category: 'WORKOUT', type: run ? 'Run' : 'Ride', start_date_local: `${s.date}T00:00:00`, name: s.title,
    description: workoutText(list, ftp), moving_time: workSeconds(list), target: run ? 'HR' : 'POWER',
    external_id: `athleten-os:${s.profile_id}:${s.key}`,
  };
}
