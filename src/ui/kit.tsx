import { AnimatePresence, motion, useDragControls } from 'motion/react';
import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { FEELS } from '../../shared/adapt.ts';
import { roster, workDay } from '../../shared/shifts.ts';
import type { ProfileData, Session, Sport } from '../../shared/types.ts';
import { SPORT_NAME } from '../../shared/types.ts';
import { fmtDuration } from '../../shared/metrics.ts';
import { Flag, I, SportIcon } from './icons.tsx';

export interface Ctx {
  data: ProfileData; today: string;
  /** Schickt eine Änderung an den Server und übernimmt den neuen Stand. */
  send: (method: string, path: string, body?: unknown, done?: string) => Promise<boolean>;
  setData: React.Dispatch<React.SetStateAction<ProfileData | null>>; toast: (m: string) => void;
  go: (tab: string) => void; leave: () => void; openSession: (s: Session) => void; openSettings: () => void;
}
export const DataCtx = createContext<Ctx>(null!);
export const useData = () => useContext(DataCtx);

export const color = (s: Sport) => ({ '--c': `var(--${s})` }) as React.CSSProperties;

export function Sheet({ open, title, sub, onClose, children }: { open: boolean; title: string; sub?: ReactNode; onClose: () => void; children: ReactNode }) {
  return createPortal(<AnimatePresence>{open && <Inner key="s" title={title} sub={sub} onClose={onClose}>{children}</Inner>}</AnimatePresence>, document.body);
}
function Inner({ title, sub, onClose, children }: { title: string; sub?: ReactNode; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null); const drag = useDragControls(); const id = useId();
  const close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    const root = document.getElementById('root')!; const before = document.activeElement as HTMLElement | null;
    root.inert = true; document.body.style.overflow = 'hidden'; ref.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close.current(); };
    addEventListener('keydown', key);
    return () => { root.inert = false; document.body.style.overflow = ''; removeEventListener('keydown', key); before?.focus?.({ preventScroll: true }); };
  }, []);
  return (
    <>
      <motion.div className="scrim" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} />
      <motion.div ref={ref} className="sheet" role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1}
        initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', stiffness: 330, damping: 36 }}
        drag="y" dragControls={drag} dragListener={false} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.7 }}
        onDragEnd={(_, i) => { if (i.offset.y > 110 || i.velocity.y > 600) onClose(); }}>
        <div className="grab" onPointerDown={(e) => drag.start(e)} />
        <div className="head"><div><h2 id={id}>{title}</h2>{sub && <p className="soft" style={{ marginTop: 4 }}>{sub}</p>}</div>
          <button className="icon-btn" onClick={onClose} aria-label="Schließen"><I n="close" /></button></div>
        <div className="content">{children}</div>
      </motion.div>
    </>
  );
}

export function SessionRow({ s, onOpen }: { s: Session; onOpen: () => void }) {
  return (
    <button className={`sess ${s.status}`} onClick={onOpen} style={color(s.sport)}>
      <span className="glyph">{s.slot === 'race' ? <Flag /> : s.status === 'done' ? <I n="check" /> : <SportIcon sport={s.sport} />}</span>
      <span style={{ minWidth: 0 }}><span className="t" style={{ display: 'block' }}>{s.title}</span>
        <span className="soft small">{s.slot === 'race' ? 'Wettkampf' : `${SPORT_NAME[s.slot === 'recovery' ? 'other' : s.sport].replace('Sonstiges', 'Erholung')}, ${fmtDuration(s.minutes * 60)}`}{s.status === 'done' ? ', erledigt' : s.status === 'skipped' ? ', ausgelassen' : ''}</span></span>
      <Intensity n={s.intensity} />
    </button>
  );
}
export const Intensity = ({ n }: { n: number }) => (
  <span className="bars" role="img" aria-label={`Intensität ${n} von 5`}>{[1, 2, 3, 4, 5].map((i) => <i key={i} className={i <= n ? 'on' : ''} style={{ height: 3 + i * 2.2 }} />)}</span>
);

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;
}
export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return <div className="seg" role="group" aria-label={label}>{options.map(([v, l]) => <button type="button" key={v} aria-pressed={v === value} onClick={() => onChange(v)}>{l}</button>)}</div>;
}

export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null); const [w, set] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return;
    set(el.clientWidth);
    const o = new ResizeObserver(() => set(el.clientWidth)); o.observe(el); return () => o.disconnect();
  }, []);
  return [ref, w] as const;
}
/** Liest deutsche und englische Dezimalzahlen. Leer ergibt null, Unlesbares NaN. */
export const parseNum = (s: string): number | null => {
  const t = s.trim().replace(',', '.');
  return t === '' ? null : /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
};
export const numStr = (n: number | null | undefined) => (n == null ? '' : String(n).replace('.', ','));

/** Vier Stufen, ein Tipp. Der Plan richtet die nächsten Tage danach aus. */
export function FeelPick({ s }: { s: Session }) {
  const { send } = useData(); const [busy, setBusy] = useState(false);
  return <div className="seg" role="group" aria-label={`Wie war ${s.title}?`}>{FEELS.map(([v, l]) => <button type="button" key={v} disabled={busy} aria-pressed={s.feel === v}
    onClick={async () => { setBusy(true); await send('PATCH', `/sessions/${s.id}`, { feel: v }, v === 4 ? 'Danke. Die nächsten Tage werden leichter.' : 'Danke, ist notiert.'); setBusy(false); }}>{l}</button>)}</div>;
}

/** Dienst an diesem Tag und die passende Zeit fürs Training. */
export function Duty({ date }: { date: string }) {
  const { data } = useData(); const s = data.shifts.find((x) => x.date === date);
  const train = data.sessions.some((x) => x.date === date && x.status === 'planned' && x.slot !== 'routine' && x.slot !== 'race');
  const hint = train ? workDay(roster(data.shifts), date).hint : '';
  if (!s?.start && !hint) return null;
  return <p className="soft small">{s?.start && <><b>Dienst</b> {s.start} bis {s.end} Uhr. </>}{hint && `${hint}.`}</p>;
}
