import { useId, useState } from 'react';
import { exercisesIn, muscleText, type Exercise } from '../../shared/exercises.ts';
import type { Step } from '../../shared/types.ts';
import { DRAW, joint, LEN, roots, type Drawing, type Frame, type Limb, type P } from './poses.ts';

const NEAR = '#e8f0ff'; const FAR = '#7f9fd0'; const TORSO = '#c3d5f5'; const HOT = '#ff8c5a'; const HOT_FAR = '#c4694a';

function bounds(d: Drawing) {
  const pts: P[] = d.frames.flatMap(({ pose: p }) => [p.sh, p.hip, [p.head[0], p.head[1] + 12] as P, ...[p.near, p.far].flatMap((s) => [s.arm.to, s.leg.to, s.leg.toe ?? s.leg.to])]);
  const xs = [...pts.map((p) => p[0]), ...(d.props ?? []).flatMap((p) => [p.box[0], p.box[0] + p.box[2]])]; const top = Math.max(...pts.map((p) => p[1]), ...(d.props ?? []).map((p) => p.box[1] + p.box[3])) + 8;
  const x0 = Math.min(...xs) - 14; const w = Math.max(...xs) + 14 - x0;
  return { x: x0, y: -top, w, h: top + 10 };
}

/** Gezeichnete Figur. Orange zeigt, wo die Arbeit passiert. */
export function Figure({ d, f, label }: { d: Drawing; f: Frame; label?: string }) {
  const p = f.pose; const r = roots(p); const b = bounds(d); const hot = (k: Drawing['hot'][number]) => !f.wrong && d.hot.includes(k);
  const line = (a: P, c: P) => `M${a[0]} ${-a[1]}L${c[0]} ${-c[1]}`; const seg = (a: P, c: P, w: number, col: string) => <path d={line(a, c)} stroke={col} strokeWidth={w} />;
  // Dunkler Rand, damit sich Arme und Beine vor dem Körper abheben
  const rim = (a: P, j: P, c: P, w: number) => <path d={`${line(a, j)}L${c[0]} ${-c[1]}`} stroke="#182747" strokeWidth={w + 3.5} />;
  const arm = (s: P, l: Limb, far: boolean) => { const j = l.joint ?? joint(s, l.to, LEN.upper, LEN.fore, l.bend ?? 1); const c = hot('arms') ? (far ? HOT_FAR : HOT) : far ? FAR : NEAR;
    return <g>{rim(s, j, l.to, 7)}{seg(j, l.to, 7, far ? FAR : NEAR)}{seg(s, j, 9, c)}<circle cx={l.to[0]} cy={-l.to[1]} r={4.6} fill={far ? FAR : NEAR} /></g>; };
  const leg = (h: P, l: Limb, far: boolean) => { const j = l.joint ?? joint(h, l.to, LEN.thigh, LEN.shin, l.bend ?? 1); const base = far ? FAR : NEAR; const on = far ? HOT_FAR : HOT;
    return <g>{rim(h, j, l.to, 10)}{l.toe && seg(l.to, l.toe, 6, base)}{seg(j, l.to, 9, (hot('shins') && !far) || hot('legs') ? on : base)}{seg(h, j, 13, (hot('thighs') && !far) || hot('legs') ? on : base)}</g>; };
  const body = hot('torso') ? HOT : TORSO;
  return (
    <svg viewBox={`${b.x} ${b.y} ${b.w} ${b.h}`} fill="none" strokeLinecap="round" strokeLinejoin="round" {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}>
      <path d={`M${b.x + 4} 0H${b.x + b.w - 4}`} stroke="#ffffff55" strokeWidth={2} />
      {d.props?.map(({ box: [x, y, w, h], faint }, i) => <rect key={i} x={x} y={-y - h} width={w} height={h} rx={2} fill={faint ? '#ffffff22' : '#ffffff40'} />)}
      {arm(r.fs, p.far.arm, !p.front)}{leg(r.fh, p.far.leg, !p.front)}
      {p.front ? <path d={`M${[r.fs, r.ns, r.nh, r.fh].map(([x, y]) => `${x} ${-y}`).join('L')}Z`} fill={body} stroke={body} strokeWidth={9} /> : seg(p.sh, p.hip, 17, body)}
      {seg(p.sh, p.head, 7, TORSO)}<circle cx={p.head[0]} cy={-p.head[1]} r={10.5} fill={NEAR} />
      {leg(r.nh, p.near.leg, false)}{arm(r.ns, p.near.arm, false)}
    </svg>
  );
}

function Guide({ e, id }: { e: Exercise; id: string }) {
  const d = DRAW[e.id];
  return (
    <div className="guide" id={id}>
      <div className="frames">{d.frames.map((f) => <figure key={f.label} className={f.wrong ? 'wrong' : ''}><Figure d={d} f={f} label={`${e.name}, ${f.label}`} /><figcaption className="small">{f.label}</figcaption></figure>)}</div>
      <ol>{e.how.map((h) => <li key={h}>{h}</li>)}</ol>
      <p><b>Achte darauf:</b> {e.watch}</p>
      {e.easier && <p><b>Leichter:</b> {e.easier}</p>}{e.harder && <p><b>Schwerer:</b> {e.harder}</p>}
      <p className="soft small">Trainiert vor allem: {muscleText(e)}</p>
    </div>
  );
}

function Row({ e, text }: { e: Exercise; text: string }) {
  const [open, setOpen] = useState(false); const id = useId(); const d = DRAW[e.id];
  return <><button className="ex" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}><span className="pic"><Figure d={d} f={d.frames[d.frames[1].wrong || e.id === 'einbeinstand' ? 0 : 1]} /></span><span>{text}<span className="soft small">{open ? 'Anleitung schließen' : 'Anleitung ansehen'}</span></span></button>{open && <Guide e={e} id={id} />}</>;
}

export function Steps({ steps }: { steps: Step[] }) {
  const any = steps.some((x) => exercisesIn(x.detail).length > 0);
  return <><ol className="steps">{steps.map((x, i) => {
    const list = exercisesIn(x.detail);
    return <li key={i}><b className="num">{x.label}</b>{list.length === 0 ? <span className="soft">{x.detail}</span> : list.length === 1 ? <Row e={list[0]} text={x.detail} />
      : <><span className="soft">Aufwärmen</span>{list.map((e) => <Row key={e.id} e={e} text={e.name} />)}</>}</li>;
  })}</ol>{any && <p className="soft small">Hör auf, wenn etwas schmerzt. Muskelbrennen ist normal, stechender Gelenkschmerz nicht.</p>}</>;
}
