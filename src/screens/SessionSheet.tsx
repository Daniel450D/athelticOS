import { useEffect, useMemo, useRef, useState } from 'react';
import { addDays, diffDays, fmtDay, fmtLong, WD_LONG, WD_SHORT, weekday } from '../../shared/dates.ts';
import { fuelFor } from '../../shared/fuel.ts';
import { fmtDuration } from '../../shared/metrics.ts';
import { dayAllows, ruleText, type Session } from '../../shared/types.ts';
import { roster, suits, workDay } from '../../shared/shifts.ts';
import { clash, rebalance, type Move } from '../../shared/rebalance.ts';
import { FuelView } from '../ui/Fuel.tsx';
import { FeelPick, Sheet, useData } from '../ui/kit.tsx';

export function SessionSheet({ session, onClose }: { session: Session | null; onClose: () => void }) {
  const { data, send } = useData();
  const last = useRef<Session | null>(null); if (session) last.current = session;
  // Nach einem Neuplanen hat dieselbe Einheit eine neue Kennung, der Schlüssel bleibt.
  const s = data.sessions.find((x) => x.key === last.current?.key) ?? last.current;
  const [move, setMove] = useState(false); const [busy, setBusy] = useState(false);
  useEffect(() => setMove(false), [session]);
  if (!s) return null;
  const act = async (body: unknown, msg: string, stay = false) => { setBusy(true); const ok = await send('PATCH', `/sessions/${s.id}`, body, msg); setBusy(false); if (ok && !stay) onClose(); };
  const done = data.activities.find((a) => a.id === s.activity_id);
  return (
    <Sheet open={!!session} title={s.title} sub={`${fmtLong(s.date)}${s.slot === 'race' ? '' : `, ${fmtDuration(s.minutes * 60)}`}`} onClose={onClose}>
      {done && <p>Erledigt mit „{done.name}“, {fmtDuration(done.seconds)}.</p>}
      {s.status === 'done' && s.slot !== 'race' && <div className="stack"><h3>Wie war’s?</h3><FeelPick s={s} /><p className="soft small">Danach richtet sich, wie viel in den nächsten Tagen ansteht.</p></div>}
      {!move && <><ol className="steps">{s.steps.map((x, i) => <li key={i}><b className="num">{x.label}</b><span className="soft">{x.detail}</span></li>)}</ol>
      <div className="stack"><h3>Ernährung</h3><FuelView fuel={fuelFor(s, data.weights.at(-1)?.kg ?? null)} date={s.date} /></div></>}
      {s.slot !== 'race' && (move
        ? <Rearrange s={s} onBack={() => setMove(false)} onDone={onClose} />
        : <div className="stack">
          {s.status === 'planned' && <button className="btn main fill" disabled={busy} onClick={() => act({ status: 'done' }, 'Erledigt. Gut gemacht.', true)}>Erledigt</button>}
          {s.status === 'planned' ? <div className={s.slot === 'routine' ? 'stack' : 'pair'}>{s.slot !== 'routine' && <button className="btn" disabled={busy} onClick={() => setMove(true)}>Umlegen</button>}<button className="btn" disabled={busy} onClick={() => act({ status: 'skipped' }, 'Einheit ausgelassen.')}>Auslassen</button></div>
            : <button className="btn fill" disabled={busy} onClick={() => act({ status: 'planned' }, 'Wieder eingeplant.')}>Wieder einplanen</button>}
        </div>)}
    </Sheet>
  );
}

/** Umlegen: Tag wählen, Ausgleich ansehen, bestätigen. Gespeichert wird erst am Schluss. */
function Rearrange({ s, onBack, onDone }: { s: Session; onBack: () => void; onDone: () => void }) {
  const { data, today, send } = useData(); const [day, setDay] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const top = useRef<HTMLDivElement>(null); const result = useRef<HTMLDivElement>(null);
  useEffect(() => { top.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, []);
  useEffect(() => { if (day) result.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [day]);
  const rules = data.profile.day_rules;
  const duty = useMemo(() => roster(data.shifts), [data.shifts]); const fits = (x: Session, d: string) => suits(workDay(duty, d), x);
  const options = useMemo(() => {
    const blocked = new Set(data.blocks.map((b) => b.date)); const from = addDays(s.date, -3) > today ? addDays(s.date, -3) : today;
    return Array.from({ length: 8 }, (_, i) => addDays(from, i)).filter((d) => d !== s.date && !data.races.some((r) => r.date === d))
      .map((d) => ({ d, busy: blocked.has(d) || !dayAllows(rules, weekday(d), s.sport) || !fits(s, d), plan: rebalance(data.sessions, s, d, { blocked, races: data.races, today, rules, fits }) }));
  }, [data, s, today]);
  const weight = (o: (typeof options)[number]) => (o.busy ? 1000 : 0) + o.plan.cost + Math.abs(diffDays(s.date, o.d));
  const best = [...options].sort((a, b) => weight(a) - weight(b))[0];
  const pick = options.find((o) => o.d === day); const of = (id: string) => data.sessions.find((x) => x.id === id)!;
  const others = pick?.plan.moves.filter((m) => m.id !== s.id) ?? []; const self = pick?.plan.moves.find((m) => m.id === s.id);
  const apply = async (moves: Move[]) => { setBusy(true); const ok = await send('POST', '/sessions/move', { moves }, `Umgelegt auf ${fmtLong(day!)}.`); setBusy(false); if (ok) onDone(); };
  const short = (d: string) => `${WD_SHORT[weekday(d)]}, ${fmtDay(d)}`;
  // Koppellauf und Erholung gehören fest zur Einheit und wandern in jedem Fall mit.
  const tied = others.filter((m) => ['brick', 'recovery'].includes(of(m.id).slot) && !m.soft && [s.date, addDays(s.date, 1)].includes(of(m.id).date));
  const alone = pick ? [{ id: s.id, date: pick.d, soft: false }, ...tied] : [];
  const optional = others.length > tied.length || self?.soft;
  const rough = pick && data.sessions.some((x) => x.id !== s.id && x.status !== 'skipped' && clash({ ...s, date: pick.d }, x));
  return (
    <div className="stack" ref={top}>
      <div className="between"><h3>Auf welchen Tag?</h3><button className="small soft" style={{ minHeight: 36, textDecoration: 'underline', textUnderlineOffset: 3 }} onClick={onBack}>Abbrechen</button></div>
      <div className="days pick">{options.map((o) => <button key={o.d} aria-pressed={o.d === day} className="num" onClick={() => setDay(o.d)}>
        <span className="d">{WD_SHORT[weekday(o.d)]}</span><span>{fmtDay(o.d)}</span><span className="d">{o.busy ? 'Belegt' : o === best ? 'Passt gut' : o.plan.conflicts.length ? 'Eng' : 'Möglich'}</span></button>)}</div>
      {pick && <div className="panel stack" ref={result} aria-live="polite">
        <h3>So sieht dein Plan dann aus</h3>
        <ul className="list">
          <li><b>{s.title}</b><div className="soft num">{short(s.date)} → {short(pick.d)}{self?.soft ? ', als lockere Einheit' : ''}</div></li>
          {others.map((m) => { const x = of(m.id); return <li key={m.id}><b>{x.title}</b><div className="soft num">{x.date !== m.date ? `${short(x.date)} → ${short(m.date)}` : `Bleibt am ${short(x.date)}`}{m.soft ? ', wird zur lockeren Einheit' : ''}</div></li>; })}
        </ul>
        {pick.busy && <p className="soft">{data.blocks.some((b) => b.date === pick.d) ? `An diesem Tag steht schon „${data.blocks.find((b) => b.date === pick.d)!.label}“ im Kalender.` : `${!dayAllows(rules, weekday(pick.d), s.sport) ? `Der ${WD_LONG[weekday(pick.d)]} ist ein fester Tag: ${ruleText(rules[weekday(pick.d)])}.` : 'Neben der Arbeit ist diese Einheit an dem Tag zu lang oder zu hart.'}`}</p>}
        {pick.plan.conflicts.length > 0 ? <p className="err">Hier folgen trotzdem intensive Einheiten aufeinander: {pick.plan.conflicts.map(([a, b]) => `${a.title} und ${b.title}`).join('; ')}. Ein anderer Tag passt besser.</p>
          : <p className="soft">{optional ? 'So folgen keine zwei intensiven Einheiten aufeinander.' : 'Die Tage davor und danach passen, sonst ändert sich nichts.'}</p>}
        <button className="btn main fill" disabled={busy} onClick={() => apply(pick.plan.moves)}>{busy ? 'Wird umgelegt …' : optional ? 'Umlegen und Plan angleichen' : 'Umlegen'}</button>
        {optional && <button className="btn fill" disabled={busy} onClick={() => apply(alone)}>Nur {s.title} umlegen</button>}
        {optional && rough && <p className="soft small">Ohne Angleichen folgen intensive Einheiten direkt aufeinander.</p>}
      </div>}
    </div>
  );
}
