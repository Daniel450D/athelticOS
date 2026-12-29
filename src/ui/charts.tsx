import { motion } from 'motion/react';
import { useState, type ReactNode } from 'react';
import { diffDays, fmtDay, monthShort } from '../../shared/dates.ts';
import { fmtNum, type FormDay, type WeekVolume } from '../../shared/metrics.ts';
import { SPORT_NAME, SPORTS, type Weight } from '../../shared/types.ts';
import { color, useWidth } from './kit.tsx';

const niceMax = (v: number) => { const s = [2, 4, 6, 8, 10, 12, 16, 20, 30, 40, 60, 80, 100, 120, 160, 200, 300]; return s.find((x) => x >= v) ?? Math.ceil(v / 100) * 100; };

/** Tippen oder Fahren wählt den nächstgelegenen Punkt, Pfeiltasten ebenso. */
function Plot({ n, height, xOf, label, tip, children }: { n: number; height: number; xOf: (i: number, w: number) => number; label: string; tip: (i: number) => ReactNode; children: (w: number, active: number | null) => ReactNode }) {
  const [ref, w] = useWidth<HTMLDivElement>(); const [a, setA] = useState<number | null>(null);
  const pick = (e: React.PointerEvent) => {
    const x = e.clientX - e.currentTarget.getBoundingClientRect().left;
    let best = 0; for (let i = 1; i < n; i++) if (Math.abs(xOf(i, w) - x) < Math.abs(xOf(best, w) - x)) best = i;
    setA(best);
  };
  const x = a === null ? 0 : xOf(a, w);
  return (
    <div ref={ref} className="chart" tabIndex={0} role="group" aria-label={`${label}. Mit den Pfeiltasten einzelne Werte lesen.`}
      onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setA(null)} onBlur={() => setA(null)}
      onKeyDown={(e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); setA((v) => Math.min(n - 1, Math.max(0, (v ?? n) + (e.key === 'ArrowLeft' ? -1 : 1)))); } }}>
      {w > 0 && <svg width={w} height={height} aria-hidden="true">{children(w, a)}</svg>}
      {a !== null && <div className="tip" role="status" style={x < w / 2 ? { left: x + 14 } : { right: w - x + 14 }}>{tip(a)}</div>}
    </div>
  );
}

function WithTable({ head, rows, children }: { head: string[]; rows: (string | number)[][]; children: ReactNode }) {
  const [t, set] = useState(false);
  return (<div className="stack">{t ? <div className="scroll-x" style={{ maxHeight: 300, overflowY: 'auto' }}><table><thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map((r) => <tr key={r[0]}>{r.map((c, i) => <td key={i} className="num">{c}</td>)}</tr>)}</tbody></table></div> : children}
    <button className="small soft" style={{ justifySelf: 'start', minHeight: 32, textDecoration: 'underline', textUnderlineOffset: 3 }} onClick={() => set(!t)}>{t ? 'Als Diagramm zeigen' : 'Als Tabelle zeigen'}</button></div>);
}

const L = 30;
export function VolumeChart({ weeks }: { weeks: WeekVolume[] }) {
  const H = 210; const B = 24; const T = 8; const max = niceMax(Math.max(...weeks.map((w) => w.total), 1));
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  const xOf = (i: number, w: number) => L + ((w - L) / weeks.length) * (i + 0.5);
  return (
    <WithTable head={['Woche ab', ...SPORTS.map((s) => SPORT_NAME[s]), 'Gesamt']} rows={[...weeks].reverse().map((w) => [fmtDay(w.start), ...SPORTS.map((s) => fmtNum(w.hours[s])), fmtNum(w.total)])}>
      <div className="legend">{SPORTS.map((s) => <span key={s} style={color(s)}><i />{SPORT_NAME[s]}</span>)}</div>
      <Plot n={weeks.length} height={H} xOf={xOf} label="Trainingsstunden pro Woche" tip={(i) => <><b>{fmtNum(weeks[i].total)} h</b> <span className="soft">ab {fmtDay(weeks[i].start)}</span>
        {SPORTS.filter((s) => weeks[i].hours[s] > 0).map((s) => <div key={s} style={color(s)}><i /><b>{fmtNum(weeks[i].hours[s])}</b><span className="soft">{SPORT_NAME[s]}</span></div>)}</>}>
        {(w, a) => <>
          {[0, max / 2, max].map((v) => <g key={v}><line x1={L} x2={w} y1={y(v)} y2={y(v)} stroke="var(--line)" /><text x={0} y={y(v) + 4}>{fmtNum(v, 0)}</text></g>)}
          {weeks.map((wk, i) => {
            const bw = Math.min(24, ((w - L) / weeks.length) * 0.62); let acc = 0; const on = SPORTS.filter((s) => wk.hours[s] > 0);
            return <motion.g key={wk.start} initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ delay: i * 0.025, duration: 0.5, ease: [0.2, 0.8, 0.2, 1] }} style={{ transformOrigin: `0px ${y(0)}px`, transformBox: 'view-box' as any }} opacity={a === null || a === i ? 1 : 0.55}>
              {on.map((s, k) => {
                const y1 = y(acc); acc += wk.hours[s]; const y2 = y(acc); const x = xOf(i, w) - bw / 2; const h = Math.max(1, y1 - y2 - (k ? 2 : 0)); const r = k === on.length - 1 ? Math.min(4, h) : 0;
                return <path key={s} fill={`var(--${s})`} d={`M${x} ${y2 + h}V${y2 + r}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}V${y2 + h}z`} />;
              })}</motion.g>;
          })}
          {weeks.map((wk, i) => (i % 3 === 0 ? <text key={wk.start} x={xOf(i, w)} y={H - 4} textAnchor="middle">{fmtDay(wk.start)}</text> : null))}
        </>}
      </Plot>
    </WithTable>
  );
}

const path = (pts: [number, number][]) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');

export function FormChart({ days }: { days: FormDay[] }) {
  const H = 200; const B = 24; const T = 8; const max = niceMax(Math.max(...days.map((d) => Math.max(d.fitness, d.fatigue)), 10));
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  const xOf = (i: number, w: number) => L + ((w - L - 6) * i) / Math.max(1, days.length - 1);
  return (
    <WithTable head={['Tag', 'Fitness', 'Ermüdung', 'Form']} rows={[...days].reverse().filter((_, i) => i % 7 === 0).map((d) => [fmtDay(d.date), fmtNum(d.fitness, 0), fmtNum(d.fatigue, 0), fmtNum(d.form, 0)])}>
      <div className="legend"><span style={{ '--c': 'var(--swim)' } as any}><i className="l" />Fitness (42 Tage)</span><span style={{ '--c': 'var(--run)' } as any}><i className="l" />Ermüdung (7 Tage)</span></div>
      <Plot n={days.length} height={H} xOf={xOf} label="Fitness und Ermüdung" tip={(i) => <><span className="soft">{fmtDay(days[i].date)}</span>
        <div style={{ '--c': 'var(--swim)' } as any}><i /><b>{fmtNum(days[i].fitness, 0)}</b><span className="soft">Fitness</span></div>
        <div style={{ '--c': 'var(--run)' } as any}><i /><b>{fmtNum(days[i].fatigue, 0)}</b><span className="soft">Ermüdung</span></div></>}>
        {(w, a) => <>
          {[0, max / 2, max].map((v) => <g key={v}><line x1={L} x2={w} y1={y(v)} y2={y(v)} stroke="var(--line)" /><text x={0} y={y(v) + 4}>{fmtNum(v, 0)}</text></g>)}
          {([['fatigue', '--run'], ['fitness', '--swim']] as const).map(([k, c]) => <motion.path key={k} d={path(days.map((d, i) => [xOf(i, w), y(d[k])]))} fill="none" stroke={`var(${c})`} strokeWidth={2} strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.1, ease: 'easeOut' }} />)}
          {a !== null && <><line x1={xOf(a, w)} x2={xOf(a, w)} y1={T} y2={H - B} stroke="var(--soft)" />{(['fatigue', 'fitness'] as const).map((k) => <circle key={k} cx={xOf(a, w)} cy={y(days[a][k])} r={5} fill={k === 'fitness' ? 'var(--swim)' : 'var(--run)'} stroke="var(--surface)" strokeWidth={2} />)}</>}
          {days.map((d, i) => (d.date.endsWith('-01') && xOf(i, w) < w - 14 ? <text key={d.date} x={xOf(i, w)} y={H - 4} textAnchor="middle">{monthShort(d.date)}</text> : null))}
        </>}
      </Plot>
    </WithTable>
  );
}

export function WeightChart({ rows, target }: { rows: Weight[]; target: number | null }) {
  const H = 210; const B = 24; const T = 14; const LW = 34;
  const vals = [...rows.map((r) => r.kg), ...(target ? [target] : [])];
  const lo = Math.floor(Math.min(...vals) - 1); const hi = Math.ceil(Math.max(...vals) + 1);
  const y = (v: number) => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
  const span = Math.max(1, diffDays(rows[0].date, rows.at(-1)!.date));
  const xOf = (i: number, w: number) => LW + 6 + ((w - LW - 14) * diffDays(rows[0].date, rows[i].date)) / span;
  return (
    <WithTable head={['Tag', 'Gewicht (kg)']} rows={[...rows].reverse().map((r) => [fmtDay(r.date), fmtNum(r.kg)])}>
      <Plot n={rows.length} height={H} xOf={xOf} label="Gewichtsverlauf" tip={(i) => <><b>{fmtNum(rows[i].kg)} kg</b><div className="soft">{fmtDay(rows[i].date)}{rows[i].source === 'garmin' ? ', Garmin' : ''}</div></>}>
        {(w, a) => <>
          {[lo, (lo + hi) / 2, hi].map((v) => <g key={v}><line x1={LW} x2={w} y1={y(v)} y2={y(v)} stroke="var(--line)" /><text x={0} y={y(v) + 4}>{fmtNum(v, v % 1 ? 1 : 0)}</text></g>)}
          {target && <><line x1={LW} x2={w} y1={y(target)} y2={y(target)} stroke="var(--soft)" strokeWidth={1.5} strokeDasharray="6 4" /><text x={w} y={y(target) - 6} textAnchor="end">Ziel {fmtNum(target)}</text></>}
          <motion.path d={path(rows.map((r, i) => [xOf(i, w), y(r.kg)]))} fill="none" stroke="var(--foam)" strokeWidth={2} strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1 }} />
          {rows.length <= 20 && rows.map((r, i) => <circle key={r.date} cx={xOf(i, w)} cy={y(r.kg)} r={4} fill="var(--foam)" stroke="var(--surface)" strokeWidth={2} />)}
          {a !== null && <circle cx={xOf(a, w)} cy={y(rows[a].kg)} r={6} fill="var(--foam)" stroke="var(--surface)" strokeWidth={2} />}
          <text x={LW} y={H - 4}>{fmtDay(rows[0].date)}</text>{rows.length > 1 && <text x={w} y={H - 4} textAnchor="end">{fmtDay(rows.at(-1)!.date)}</text>}
        </>}
      </Plot>
    </WithTable>
  );
}
