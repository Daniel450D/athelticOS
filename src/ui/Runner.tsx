import { motion } from 'motion/react';
import type { Metric } from '../../shared/gait.ts';

type P = [number, number]; // y nach unten, Boden bei 200
interface Pose { sh: P; hip: P; head: P; near: { el: P; ha: P; kn: P; an: P; to: P; he: P }; far: { el: P; ha: P; kn: P; an: P; to: P } }
const LAND: Pose = { sh: [70, 58], hip: [63, 106], head: [77, 32], near: { el: [50, 78], ha: [66, 96], kn: [84, 143], an: [93, 184], to: [111, 183], he: [88, 192] }, far: { el: [86, 80], ha: [104, 68], kn: [58, 149], an: [18, 150], to: [12, 166] } };
const MID: Pose = { sh: [71, 62], hip: [64, 110], head: [78, 36], near: { el: [62, 88], ha: [84, 92], kn: [80, 150], an: [60, 187], to: [78, 197], he: [54, 196] }, far: { el: [62, 88], ha: [84, 82], kn: [72, 154], an: [32, 146], to: [26, 162] } };
const PUSH: Pose = { sh: [74, 56], hip: [66, 104], head: [81, 30], near: { el: [90, 78], ha: [107, 64], kn: [51, 146], an: [22, 176], to: [36, 193], he: [12, 180] }, far: { el: [54, 77], ha: [71, 94], kn: [100, 132], an: [86, 170], to: [103, 175] } };
const POSE: Record<Metric, Pose> = { cadence: PUSH, contact: MID, lean: PUSH, bounce: PUSH, overstride: LAND, shank: LAND, foot: LAND, kneeIn: LAND, kneeMid: MID, hip: PUSH, elbow: MID };
const HOT = '#ffb84d'; const NEAR = '#e8f0ff'; const FAR = '#7f9fd0';

const L = (...p: P[]) => `M${p.map((q) => q.join(' ')).join('L')}`;
/** Bogen um einen Punkt zwischen zwei Richtungen */
function arc(c: P, a: P, b: P, r: number) {
  const u = Math.atan2(a[1] - c[1], a[0] - c[0]); const v = Math.atan2(b[1] - c[1], b[0] - c[0]); const s = ((v - u + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
  const at = (w: number): P => [c[0] + Math.cos(w) * r, c[1] + Math.sin(w) * r]; return `M${at(u).join(' ')}A${r} ${r} 0 0 ${s > 0 ? 1 : 0} ${at(v).join(' ')}`;
}

/** Figur mit dem gemessenen Winkel in Gelb */
export function Runner({ m }: { m: Metric }) {
  const p = POSE[m]; const n = p.near; const f = p.far; const hot = (...k: Metric[]) => (k.includes(m) ? HOT : NEAR);
  const guide = (d: string) => <path d={d} stroke={HOT} strokeWidth={2.4} strokeDasharray="5 6" />;
  const mark = (d: string, i = 0) => <motion.path d={d} stroke={HOT} strokeWidth={3.4} initial={{ pathLength: 0 }} whileInView={{ pathLength: 1 }} viewport={{ once: true }} transition={{ duration: 0.6, delay: 0.25 + i * 0.15 }} />;
  return (
    <svg className="runner" viewBox="0 8 128 198" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 201H124" stroke="#ffffff45" strokeWidth={2} />
      <g stroke={FAR}><path d={L(p.sh, f.el, f.ha)} strokeWidth={6} /><path d={L(p.hip, f.kn, f.an, f.to)} strokeWidth={8} /></g>
      <path d={L(p.sh, p.hip)} stroke={hot('lean')} strokeWidth={15} /><circle cx={p.head[0]} cy={p.head[1]} r={11} fill={NEAR} />
      <path d={L(p.hip, n.kn)} stroke={hot('kneeIn', 'kneeMid', 'hip')} strokeWidth={11} /><path d={L(n.kn, n.an)} stroke={hot('shank', 'kneeIn', 'kneeMid')} strokeWidth={8.5} /><path d={L(n.he, n.to)} stroke={hot('foot', 'contact')} strokeWidth={7} />
      <path d={L(p.sh, n.el, n.ha)} stroke="#14233c" strokeWidth={10} /><path d={L(p.sh, n.el, n.ha)} stroke={hot('elbow')} strokeWidth={6.5} />
      {m === 'lean' && <>{guide(L(p.hip, [p.hip[0], 22]))}{mark(arc(p.hip, [p.hip[0], 20], p.sh, 74))}</>}
      {m === 'overstride' && <>{guide(L(p.hip, [p.hip[0], 199]))}{mark(L([p.hip[0], 170], [n.an[0] - 4, 170]))}{mark(L([n.an[0] - 11, 164], [n.an[0] - 4, 170], [n.an[0] - 11, 176]), 1)}</>}
      {m === 'shank' && <>{guide(L(n.kn, [n.kn[0], 199]))}{mark(arc(n.kn, [n.kn[0], 199], n.an, 34))}</>}
      {m === 'foot' && <>{guide(L(n.he, [n.he[0] + 36, n.he[1] + 2]))}{mark(arc(n.he, [n.he[0] + 30, n.he[1] + 2], n.to, 31))}</>}
      {(m === 'kneeIn' || m === 'kneeMid') && mark(arc(n.kn, p.hip, n.an, 21))}
      {m === 'hip' && <>{guide(L(p.hip, [p.hip[0], 170]))}{mark(arc(p.hip, [p.hip[0], 170], n.kn, 50))}</>}
      {m === 'elbow' && mark(arc(n.el, p.sh, n.ha, 15))}
      {m === 'bounce' && <>{guide('M44 16H118')}{guide('M44 46H118')}{mark('M112 19V43')}{mark('M107 25L112 19L117 25M107 37L112 43L117 37', 1)}</>}
      {m === 'cadence' && mark('M6 120h12l4-16 6 30 5-22 3 8h8')}
      {m === 'contact' && [0, 1].map((i) => <g key={i}>{mark(i ? 'M88 182A26 26 0 0 1 96 199' : 'M44 182A26 26 0 0 0 36 199', i)}</g>)}
    </svg>
  );
}
