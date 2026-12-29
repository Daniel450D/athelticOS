import { motion } from 'motion/react';
import { useEffect, useMemo, useRef } from 'react';
import { diffDays, fmtDay, monthShort } from '../../shared/dates.ts';
import { PHASE_NAME, type PlanWeek, type Race } from '../../shared/types.ts';
import { useWidth } from './kit.tsx';

const STEP = 46; const H = 246; const TOP = 54; const BASE = 172;

/** Die ganze Saison als Dünung: drei Wellen bauen sich auf, dann läuft das Wasser ab. */
export function SeasonWave({ weeks, races, today, active, onPick }: { weeks: PlanWeek[]; races: Race[]; today: string; active: string; onPick: (start: string) => void }) {
  const box = useRef<HTMLDivElement>(null); const [wrap, w] = useWidth<HTMLDivElement>();
  const edge = Math.max(20, (w - 760) / 2 + 20);
  const width = Math.max(w, edge * 2 + STEP * weeks.length);
  const max = Math.max(...weeks.map((x) => x.hours));
  const pts = useMemo(() => weeks.map((k, i): [number, number] => [edge + STEP * (i + 0.5), BASE - ((BASE - TOP) * k.hours) / max]), [weeks, edge, max]);
  const line = useMemo(() => pts.reduce((d, [x, y], i) => (i ? `${d}C${pts[i - 1][0] + STEP * 0.45} ${pts[i - 1][1]} ${x - STEP * 0.45} ${y} ${x} ${y}` : `M0 ${y}L${x} ${y}`), '') + `L${width} ${pts.at(-1)?.[1] ?? BASE}`, [pts, width]);
  const blocks = weeks.reduce<{ p: PlanWeek['phase']; from: number; n: number }[]>((l, k, n) => { const z = l.at(-1); if (z?.p === k.phase) z.n++; else l.push({ p: k.phase, from: n, n: 1 }); return l; }, []);
  const at = weeks.findIndex((k) => today >= k.start && diffDays(k.start, today) < 7);
  const xDay = (d: string) => edge + (STEP * (diffDays(weeks[0].start, d) + 0.5)) / 7;
  const i = weeks.findIndex((k) => k.start === active);
  useEffect(() => { if (w && i >= 0) box.current?.scrollTo({ left: pts[i][0] - w / 2, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }, [i, w > 0]);
  if (!weeks.length) return null;
  return (
    <div className="season" ref={wrap}>
      <div className="scroller" ref={box}>
        <svg width={width} height={H} role="group" aria-label="Saisonverlauf, jede Welle ist eine Woche">
          <defs><linearGradient id="deep" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#bee2e8" stopOpacity=".3" /><stop offset="1" stopColor="#bee2e8" stopOpacity="0" /></linearGradient></defs>
          <path d={`${line}V${BASE + 14}H0Z`} fill="url(#deep)" />
          <motion.path d={line} fill="none" stroke="var(--foam)" strokeWidth={2.2} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.6, ease: 'easeInOut' }} />
          {blocks.map((b, n) => { const bw = b.n * STEP - 4; const on = at >= b.from && at < b.from + b.n; const label = PHASE_NAME[b.p]; return <g key={b.from}><motion.rect x={edge + b.from * STEP + 2} y={BASE + 20} width={bw} height={26} rx={7} fill={on ? 'var(--act)' : '#ffffff26'} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5 + n * 0.08 }} />{label.length * 7 + 14 < bw && <text x={edge + b.from * STEP + 11} y={BASE + 37} fill="var(--text)" fontSize="12">{label}</text>}</g>; })}
          {today >= weeks[0].start && <><line x1={xDay(today)} x2={xDay(today)} y1={TOP - 14} y2={BASE + 14} stroke="var(--soft)" /><text x={xDay(today)} y={TOP - 20} textAnchor="middle" fill="var(--soft)" fontSize="12">Heute</text></>}
          {races.filter((r) => r.date >= weeks[0].start && xDay(r.date) < width - edge).map((r, n) => <g key={r.id}><line x1={xDay(r.date)} x2={xDay(r.date)} y1={n % 2 ? 36 : 20} y2={BASE + 14} stroke="var(--text)" strokeWidth={r.priority === 'A' ? 2 : 1} />
            <text x={xDay(r.date) - 6} y={n % 2 ? 44 : 28} textAnchor="end" fill="var(--text)" fontSize="13" fontWeight="600">{r.name.length > 20 ? `${r.name.slice(0, 19)}…` : r.name}</text></g>)}
          {weeks.map((k, n) => (n === 0 || monthShort(k.start) !== monthShort(weeks[n - 1].start) ? <text key={k.start} x={pts[n][0]} y={H - 8} textAnchor="middle" fill="var(--soft)" fontSize="12">{monthShort(k.start)}</text> : null))}
          {weeks.map((k, n) => <g key={k.start} role="button" tabIndex={0} aria-label={`Woche ab ${fmtDay(k.start)}, ${k.hours} Stunden`} style={{ cursor: 'pointer' }} onClick={() => onPick(k.start)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(k.start); } }}>
            <rect x={pts[n][0] - STEP / 2} y={TOP - 10} width={STEP} height={BASE - TOP + 30} fill="transparent" /></g>)}
          {i >= 0 && <motion.circle initial={false} animate={{ cx: pts[i][0], cy: pts[i][1] }} r={8} fill="var(--text)" stroke="var(--deep)" strokeWidth={3} />}
        </svg>
      </div>
    </div>
  );
}
