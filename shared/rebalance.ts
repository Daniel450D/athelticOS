import { addDays, diffDays, monday, weekday } from './dates.ts';
import { dayAllows, type DayRule, type Race, type Session } from './types.ts';

/** Eine Änderung am Plan. `soft` macht aus Intervallen eine lockere Einheit. */
export interface Move { id: string; date: string; soft: boolean }
export interface Rebalanced {
  moves: Move[];
  /** Intensive Einheiten, die sich trotz Ausgleich nicht trennen lassen */
  conflicts: [Session, Session][];
  /** Je kleiner, desto weniger Eingriff und Konflikt */
  cost: number;
}
type S = Pick<Session, 'slot' | 'intensity' | 'date'>;

const LONG = ['longrun', 'longride'];
export const isIntensive = (s: Pick<Session, 'slot' | 'intensity'>) =>
  s.slot === 'race' || LONG.includes(s.slot) || ((s.slot === 'runq' || s.slot === 'bikeq') && s.intensity >= 3);

/** Lange Ausfahrt und langer Lauf dürfen am Wochenende aufeinander folgen, das ist so gewollt. */
export function clash(a: S, b: S): boolean {
  if (!isIntensive(a) || !isIntensive(b) || (a.date !== b.date && Math.abs(diffDays(a.date, b.date)) > 1)) return false;
  const weekendPair = a.slot !== b.slot && LONG.includes(a.slot) && LONG.includes(b.slot) && a.date !== b.date;
  return !(weekendPair && [a, b].every((x) => weekday(x.date) >= 5));
}

interface Ctx { blocked: Set<string>; races: Race[]; today: string; rules?: DayRule[]; fits?: (s: Session, date: string) => boolean }
type State = Map<string, { date: string; soft: boolean }>;

/** Mitwandernde Einheiten: Koppellauf mit der Ausfahrt, Erholung nach dem langen Lauf. */
function linked(sessions: Session[], s: Session): Session | undefined {
  const open = (x: Session) => x.status === 'planned';
  if (s.slot === 'longride') return sessions.find((x) => x.slot === 'brick' && x.date === s.date && open(x));
  if (s.slot === 'longrun') return sessions.find((x) => x.slot === 'recovery' && x.date === addDays(s.date, 1) && open(x));
}

export function rebalance(all: Session[], moving: Session, target: string, ctx: Ctx): Rebalanced {
  const near = (d: string) => [moving.date, target].some((x) => Math.abs(diffDays(x, d)) <= 3);
  // Eine Woche Umfeld genügt, weil nur Nachbartage zählen.
  const field = all.filter((s) => s.status !== 'skipped' && [moving.date, target].some((x) => Math.abs(diffDays(x, s.date)) <= 9)
    && !(s.status === 'planned' && s.date < ctx.today && s.id !== moving.id));
  const free = field.filter((s) => s.id !== moving.id && s.status === 'planned' && s.date >= ctx.today && near(s.date) && !['race', 'recovery', 'brick', 'routine'].includes(s.slot));
  const byId = new Map(field.map((s) => [s.id, s]));

  const put = (st: State, s: Session, date: string, soft = false): State => {
    const next = new Map(st); next.set(s.id, { date, soft });
    const l = linked(field, s);
    if (l) next.set(l.id, { date: s.slot === 'longrun' ? addDays(date, 1) : date, soft: false });
    return next;
  };
  const place = (st: State): Session[] => field.map((s) => {
    const c = st.get(s.id);
    return c ? { ...s, date: c.date, intensity: c.soft ? 2 : s.intensity } : s;
  });

  const after = new Map<string, string>();
  const nextDay = (d: string) => { let n = after.get(d); if (!n) after.set(d, (n = addDays(d, 1))); return n; };
  const eves = new Set(ctx.races.filter((r) => r.priority !== 'C').map((r) => addDays(r.date, -1)));

  const cost = (st: State): number => {
    const now = place(st); let c = 0;
    const days = new Map<string, Session[]>();
    for (const s of now) { const l = days.get(s.date); if (l) l.push(s); else days.set(s.date, [s]); }
    for (const [d, list] of days) {
      const real = list.filter((s) => s.slot !== 'brick');
      if (real.length > 2) c += 60 * (real.length - 2);
      const rec = real.some((s) => s.slot === 'recovery');
      if (rec) c += 60 * (real.length - 1);
      if (new Set(real.map((s) => s.sport)).size < real.length && !rec) c += 30;
      const hard = list.filter(isIntensive);
      if (hard.length > 1) c += 150 * (hard.length - 1);
      for (const a of hard) for (const b of days.get(nextDay(d)) ?? []) if (clash(a, b)) c += 100;
      if (hard.some((s) => s.slot !== 'race') && eves.has(d)) c += 150;
    }
    for (const [id, { date, soft }] of st) {
      const s = byId.get(id)!;
      if (s.slot === 'recovery' || s.slot === 'brick') continue;
      if (soft) c += s.id === moving.id ? 50 : 40;
      if (s.id === moving.id || date === s.date) continue;
      c += 10 + 2 * Math.abs(diffDays(s.date, date));
      if (LONG.includes(s.slot) && weekday(s.date) >= 5 && weekday(date) < 5) c += 100;
      if (s.slot === 'swim' && weekday(s.date) === 4) c += 8;
    }
    return c;
  };

  let state = put(new Map(), moving, target); let best = cost(state);
  /** Alle Einzelschritte: eine Einheit auf einen anderen Tag derselben Woche legen oder entschärfen. */
  const steps = (st: State): State[] => {
    const out: State[] = [];
    for (const s of free) {
      if (st.has(s.id)) continue;
      for (let i = 0; i < 7; i++) {
        const d = addDays(monday(s.date), i);
        if (d === s.date || d < ctx.today || ctx.blocked.has(d) || !dayAllows(ctx.rules, i, s.sport) || (ctx.fits && !ctx.fits(s, d)) || ctx.races.some((r) => r.date === d)) continue;
        out.push(put(st, s, d));
      }
    }
    for (const s of [moving, ...free]) {
      const at = st.get(s.id);
      if ((s.slot === 'runq' || s.slot === 'bikeq') && s.intensity >= 3 && !at?.soft) out.push(put(st, s, at?.date ?? s.date, true));
    }
    return out;
  };
  for (let round = 0; round < 3; round++) {
    const one = steps(state).map((st) => ({ st, c: cost(st) }));
    // Zu zweit geht mehr: So werden auch Tausche zwischen zwei Tagen gefunden.
    // Nur die aussichtsreichsten ersten Schritte weiterverfolgen, damit es am Handy flott bleibt.
    const two = best >= 100 ? [...one].sort((a, b) => a.c - b.c).slice(0, 16).flatMap(({ st }) => steps(st).map((x) => ({ st: x, c: cost(x) }))) : [];
    const top = [...one, ...two].reduce<{ st: State; c: number } | null>((m, x) => (!m || x.c < m.c ? x : m), null);
    if (!top || top.c >= best) break;
    state = top.st; best = top.c;
  }

  const now = place(state); const conflicts: [Session, Session][] = [];
  for (const a of now) for (const b of now) {
    if (a.id !== b.id && (a.date < b.date || (a.date === b.date && a.id < b.id)) && clash(a, b) && (near(a.date) || near(b.date))) conflicts.push([a, b]);
  }
  return {
    moves: [...state].filter(([id, m]) => m.soft || byId.get(id)!.date !== m.date).map(([id, m]) => ({ id, ...m })),
    conflicts,
    cost: best,
  };
}
