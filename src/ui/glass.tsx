import { animate, motion, useReducedMotion } from 'motion/react';
import { useEffect, useRef, type ReactNode } from 'react';
import { fmtNum } from '../../shared/metrics.ts';
import { LEVELS, type Muscle } from '../../shared/muscles.ts';

/** Zahl, die beim Erscheinen hochzählt und bei neuen Werten weiterläuft. */
export function Count({ v, digits = 0 }: { v: number; digits?: number }) {
  const ref = useRef<HTMLSpanElement>(null); const from = useRef(0); const still = useReducedMotion();
  useEffect(() => {
    const el = ref.current!; const start = from.current; from.current = v;
    if (still || start === v) { el.textContent = fmtNum(v, digits); return; }
    const c = animate(start, v, { duration: 0.9, ease: [0.16, 0.8, 0.3, 1], onUpdate: (x) => { el.textContent = fmtNum(x, digits); } });
    return () => c.stop();
  }, [v, digits, still]);
  return <><span ref={ref} aria-hidden="true" className="num">{fmtNum(still ? v : 0, digits)}</span><span className="sr">{fmtNum(v, digits)}</span></>;
}

/** Überschrift in zwei Sätzen: erst die Lage, dann in Blau, was daraus folgt. */
export function Headline({ over, a, b, facts = [], tall }: { over?: string; a: string; b?: string; facts?: (string | false | null | undefined)[]; tall?: boolean }) {
  const f = facts.filter(Boolean) as string[];
  return <header className={`headline ${tall ? 'tall' : ''}`}>{over && <p className="small over">{over}</p>}<h1>{a}{b && <> <span className="azure">{b}</span></>}</h1>{f.length > 0 && <ul className="facts-line small">{f.map((x) => <li key={x}>{x}</li>)}</ul>}</header>;
}

export function Card({ title, pill, live, foot, children, wide, onClick }: { title: string; pill?: string; live?: boolean; foot?: ReactNode; children: ReactNode; wide?: boolean; onClick?: () => void }) {
  return <section className={`panel card ${wide ? 'wide-card' : ''}`}>
    <header><h2>{title}</h2>{onClick ? <button className="pill" onClick={onClick}>{pill}</button> : pill && <span className="pill">{live && <i className="dot" />}{pill}</span>}</header>
    {children}{foot && <p className="foot-note small soft">{foot}</p>}</section>;
}
export const Big = ({ children, unit }: { children: ReactNode; unit?: ReactNode }) => <p className="big-n">{children}{unit && <small>{unit}</small>}</p>;

export function Ring({ value, label }: { value: number; label: string }) {
  const r = 52; const c = 2 * Math.PI * r;
  const tone = value >= 50 ? '#35d07f' : value >= 35 ? '#f2b544' : '#ff6b6b';
  return <div className="ring" role="img" aria-label={`${label}: ${value} von 100`}><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r={r} fill="none" stroke="#ffffff1f" strokeWidth="7" />
    <motion.circle cx="60" cy="60" r={r} fill="none" stroke={tone} strokeWidth="7" strokeLinecap="round" transform="rotate(-90 60 60)" strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - value / 100) }} transition={{ duration: 1.1, ease: [0.16, 0.8, 0.3, 1] }} /></svg>
    <div aria-hidden="true"><span className="big-n" style={{ margin: 0 }}><Count v={value} /></span><span className="small soft">von 100</span></div></div>;
}

const HALF = 'M49.6 26L55 27L55.5 33C60 36 68 36.5 71.5 40C75 43.5 75.5 50 76 58C76.5 66 78.5 72 80 80C81.5 90 84 100 85.5 108C86.5 113 85 118 82.5 118C80 118 79.5 113 78.5 108C76 98 72.5 90 71 80C70 73 69 66 67.5 60C67 70 65.5 78 65 86C65 94 68 100 69 110C70.5 124 68.5 138 67 150C66.5 156 68.5 164 68 174C67.5 186 64 198 63.5 208C63.5 213 67 217 66 220C64 222 57 222 56 219C55.5 214 57 208 56.5 200C55.5 188 54.5 178 55.5 166C56 158 54.5 150 53.5 142C52.5 132 51.5 122 50.5 114L49.6 114Z';
const DELT = 'M66.5 38C71 38.5 74.3 42 74.3 50C73.8 53 72 54 70 51C67.7 47 66 43 66.5 38Z';
const ARM = 'M70.5 56C73 56.5 75 58 75.2 62C75.8 68 76.8 72 76.8 76C75 78 73 77 72 74C70.6 68 70 62 70.5 56Z';
const CALF = 'M57.2 158C60 154 65 155 66.6 161C67.3 172 65 186 62.5 195C60 195 58 190 57.4 182C56.6 174 56.3 165 57.2 158Z';
const FRONT: [Muscle, string][] = [['schultern', DELT], ['brust', 'M51 40.5C56 38.5 62.5 39 65.8 44.5C67.4 48.5 66.5 53 62 55.3C58 57 53 56 51 53Z'],
  ['bauch', 'M50.8 58.5L56.3 60C57.3 68 56.8 80 54.4 90L50.8 95Z'], ['seite', 'M58.4 59.5C62 58.5 64.8 57 66.2 55.5C66.2 64 65 74 63.4 84C61 87.5 58.4 88.5 57.4 87.5C58.9 78 59.2 68 58.4 59.5Z'],
  ['arme', ARM], ['oberschenkel', 'M52.6 104C57 98.5 63.8 98 66.2 103.5C68.6 114 67.8 130 65.8 143C62 148.6 57.2 147.6 55.8 142C53.8 130 52.2 116 52.6 104Z'], ['waden', CALF]];
const BACK: [Muscle, string][] = [['nacken', 'M50.8 28.5L54.3 31.5C57 36 61.5 37.6 64.6 39C60 44 55 52 50.8 61Z'], ['schultern', DELT],
  ['ruecken', 'M52 62.5C56 54.5 62 49.8 67 50.8C67 60 65 72 60.8 79.5C57 81.6 53.6 78 52 72Z'], ['arme', ARM], ['kreuz', 'M50.8 79C54 82.6 57.6 84.4 60 84.4C59 90 56 93.6 50.8 94.6Z'],
  ['gesaess', 'M50.9 97C56 94.4 63.6 93.6 66 100.4C68 107 65.8 114.6 60 116.6C55 117.8 51.6 116 50.9 112Z'], ['beinbeuger', 'M52.7 120.4C57 121.4 63.8 119.6 67 116C67.6 126 66.8 136 65.3 146C62 149.6 57.6 148.6 56.2 145C54.2 137 53.2 128 52.7 120.4Z'], ['waden', CALF]];

export function MuscleMap({ levels }: { levels: Record<Muscle, 0 | 1 | 2 | 3> }) {
  const fig = (parts: [Muscle, string][], label: string, delay: number) => (
    <figure><svg viewBox="12 2 76 222" role="img" aria-label={`${label}: ${parts.map(([m]) => `${m} ${LEVELS[levels[m]].name}`).join(', ')}`}>
      <g fill="#6f9be066"><ellipse cx="50" cy="15.5" rx="8.6" ry="11" /><path d={HALF} /><path d={HALF} transform="matrix(-1 0 0 1 100 0)" /></g>
      {parts.map(([m, d], i) => levels[m] > 0 && <motion.g key={m} initial={{ opacity: 0 }} animate={{ opacity: 0.95 }} transition={{ delay: delay + i * 0.1, duration: 0.5 }} fill={LEVELS[levels[m]].color} stroke="#0b1730" strokeWidth=".5"><path d={d} /><path d={d} transform="matrix(-1 0 0 1 100 0)" /></motion.g>)}
    </svg><figcaption className="small soft">{label}</figcaption></figure>);
  return <div className="muscles">{fig(FRONT, 'Vorne', 0.35)}{fig(BACK, 'Hinten', 0.75)}</div>;
}
