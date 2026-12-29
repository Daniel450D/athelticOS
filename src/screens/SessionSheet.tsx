import { useEffect, useRef, useState } from 'react';
import { addDays, fmtDay, fmtLong, WD_SHORT, weekday } from '../../shared/dates.ts';
import { fuelFor } from '../../shared/fuel.ts';
import { fmtDuration } from '../../shared/metrics.ts';
import type { Session } from '../../shared/types.ts';
import { FuelView } from '../ui/Fuel.tsx';
import { Sheet, useData } from '../ui/kit.tsx';

export function SessionSheet({ session, onClose }: { session: Session | null; onClose: () => void }) {
  const { data, today, send } = useData();
  const last = useRef<Session | null>(null); if (session) last.current = session;
  // Nach einem Neuplanen hat dieselbe Einheit eine neue Kennung, der Schlüssel bleibt.
  const s = data.sessions.find((x) => x.key === last.current?.key) ?? last.current;
  const [move, setMove] = useState(false); const [busy, setBusy] = useState(false);
  useEffect(() => setMove(false), [session]);
  if (!s) return null;
  const act = async (body: unknown, msg: string) => { setBusy(true); const ok = await send('PATCH', `/sessions/${s.id}`, body, msg); setBusy(false); if (ok) onClose(); };
  const done = data.activities.find((a) => a.id === s.activity_id);
  const from = s.date > today ? addDays(s.date, -3) : today;
  const options = Array.from({ length: 8 }, (_, i) => addDays(from, i)).filter((d) => d >= today && d !== s.date);
  return (
    <Sheet open={!!session} title={s.title} sub={`${fmtLong(s.date)}${s.slot === 'race' ? '' : `, ${fmtDuration(s.minutes * 60)}`}`} onClose={onClose}>
      {done && <p>Erledigt mit „{done.name}“, {fmtDuration(done.seconds)}.</p>}
      <ol className="steps">{s.steps.map((x, i) => <li key={i}><b className="num">{x.label}</b><span className="soft">{x.detail}</span></li>)}</ol>
      <div className="stack"><h3>Ernährung</h3><FuelView fuel={fuelFor(s, data.weights.at(-1)?.kg ?? null)} /></div>
      {s.slot !== 'race' && (move
        ? <div className="stack"><h3>Auf welchen Tag?</h3>{s.slot === 'longrun' && <p className="soft">Die aktive Erholung wandert mit und bleibt am Tag danach.</p>}
          <div className="days" style={{ gridTemplateColumns: 'repeat(4,1fr)' }}>{options.map((d) => <button key={d} disabled={busy} className="num" style={{ background: 'var(--surface)' }} onClick={() => act({ date: d }, `Verschoben auf ${fmtDay(d)}.`)}><span className="d">{WD_SHORT[weekday(d)]}</span><span>{fmtDay(d)}</span></button>)}</div></div>
        : <div className="stack">
          {s.status === 'planned' && <button className="btn main fill" disabled={busy} onClick={() => act({ status: 'done' }, 'Erledigt. Gut gemacht.')}>Erledigt</button>}
          {s.status === 'planned' ? <div className="pair"><button className="btn" disabled={busy} onClick={() => setMove(true)}>Verschieben</button><button className="btn" disabled={busy} onClick={() => act({ status: 'skipped' }, 'Einheit ausgelassen.')}>Auslassen</button></div>
            : <button className="btn fill" disabled={busy} onClick={() => act({ status: 'planned' }, 'Wieder eingeplant.')}>Wieder einplanen</button>}
        </div>)}
    </Sheet>
  );
}
