import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { fmtDay } from '../../shared/dates.ts';
import { GaitError, MAX_TURN, MIN_FPS, MOMENTS, type Gait, type Metric, type Moment, type Pt } from '../../shared/gait.ts';
import { fmtNum } from '../../shared/metrics.ts';
import { before, CLASSES, economy, GROUPS, range, rate, rhythm, SOURCES, SPEC, strike, tips, total, type Rated } from '../../shared/stride.ts';
import type { ProfileData } from '../../shared/types.ts';
import { ApiError, call } from '../lib/api.ts';
import type { Crop } from '../lib/pose.ts';
import { Big, Card, Count, Headline } from '../ui/glass.tsx';
import { I } from '../ui/icons.tsx';
import { Field, numStr, parseNum, Seg, useData } from '../ui/kit.tsx';
import { Runner } from '../ui/Runner.tsx';

const MOMENT: Record<Moment, string> = { land: 'Aufsetzen', mid: 'Stütz', push: 'Abdruck' };
const show = (m: Metric, v: number) => `${fmtNum(v, SPEC[m].digits).replace('-', '−')}${SPEC[m].unit === '°' ? '°' : ` ${SPEC[m].unit}`}`;
/** Mit wenigen Werten wäre eine Note irreführend. */
const grade = (r: Rated[]) => (r.length >= 6 ? total(r) : null);
const tone = (s: number) => (s >= 4.5 ? '#35d07f' : s >= 3 ? '#f2b544' : '#ff7a6b');

/** Einstieg auf der Analyse-Seite */
export function StrideCard() {
  const { data, go } = useData(); const g = data.gaits[0]; const r = g ? rate(g) : [];
  return <Card title="Laufstil" pill={g ? 'Öffnen' : 'Neu'} onClick={() => go('laufstil')} foot={g ? `Zuletzt am ${fmtDay(g.date)}` : 'Das Video bleibt auf deinem Handy.'}>
    {g ? <>{grade(r) !== null && <Big unit="von 5"><Count v={grade(r)!} digits={1} /></Big>}<p className="soft">{tips(r, 1)[0]?.tip?.goal ?? (r.length ? 'Alle gemessenen Werte liegen im Zielbereich.' : 'Beim letzten Video war zu wenig messbar.')}</p></>
      : <p>Film dich beim Laufen von der Seite. Du bekommst Haltung, Winkel und die besten Hebel zur Verbesserung.</p>}
    <button className="btn main" onClick={() => go('laufstil')}>{g ? 'Laufstil ansehen' : 'Laufstil analysieren'}</button></Card>;
}

export function Stride() {
  const { data, go } = useData(); const [id, setId] = useState<string | null>(null); const [fresh, setFresh] = useState(false);
  const list = data.gaits; const g = list.find((x) => x.id === id) ?? list[0];
  const back = <div className="bar-top"><button className="who" onClick={() => go('analyse')}><span style={{ rotate: '90deg', display: 'grid' }}><I n="down" size={20} /></span>Analyse</button></div>;
  if (!g || fresh) return <>{back}<Record onDone={() => { setFresh(false); setId(null); scrollTo(0, 0); }} onCancel={g ? () => setFresh(false) : undefined} /></>;
  return <>{back}<Report key={g.id} g={g} old={before(list, g)} onNew={() => { setFresh(true); scrollTo(0, 0); }} pick={(x) => { setId(x); scrollTo({ top: 0, behavior: 'smooth' }); }} /></>;
}

// ---------- Ergebnis ----------
function Report({ g, old, onNew, pick }: { g: Gait; old: Gait | null; onNew: () => void; pick: (id: string) => void }) {
  const { data, send } = useData(); const r = useMemo(() => rate(g), [g]); const best = tips(r); const all = grade(r); const eco = economy(g); const beat = rhythm(g);
  const good = r.filter((x) => x.score >= 4.5).sort((a, b) => SPEC[b.m].weight - SPEC[a.m].weight).slice(0, 3); const oblique = g.turn > MAX_TURN; const [sure, setSure] = useState(false);
  return (
    <>
      <Headline over={`Laufstil, ${fmtDay(g.date)}`} a={all !== null ? `${fmtNum(all, 1)} von 5 Punkten.` : `Nur ${r.length} ${r.length === 1 ? 'Wert' : 'Werte'} messbar.`} b={all === null && oblique ? 'Film dich genau von der Seite.' : best[0]?.tip!.goal ?? 'Alle Werte im Zielbereich.'} facts={[`${g.strides} Doppelschritte`, g.speed !== null && `${numStr(g.speed)} km/h`, `${g.fps} Bilder/s`]} />
      <div className="grid">
        <Film g={g} profile={data.profile.id} />
        {oblique && <section className="panel wide-card stack" role="note"><h2>Die Kamera stand schräg</h2><p>Winkel, Aufsatz und Bodenzeit lassen sich so nicht verlässlich messen und fehlen deshalb. Schrittfrequenz und Auf und Ab sind trotzdem brauchbar. Stell das Handy beim nächsten Mal genau quer zur Laufrichtung auf.</p></section>}
        <Card title={all !== null ? 'Gesamtnote' : 'Deine Werte'} pill={`${r.length} Werte`}>{all !== null && <Big unit="von 5"><Count v={all} digits={1} /></Big>}
          <ul className="stars">{r.map((x, i) => <li key={x.m}><span>{SPEC[x.m].name}</span><Stars v={x.score} delay={0.2 + i * 0.05} /></li>)}</ul></Card>
        {beat && <div className="stack">
          {eco && <Card title="Laufökonomie" pill="Einordnung" foot="Geschätzt aus Auf und Ab, Federung und Schrittfrequenz. Den echten Verbrauch in J/kg/m misst nur ein Labor."><Classes v={eco} /></Card>}
          {beat && <Card title="Boden und Flug" pill="je Schritt"><div className="ringrow"><Beat share={beat.share} /><ul className="kv"><li><span className="soft">Boden</span><b className="num">{fmtNum(g.values.contact!, 0)} ms</b></li><li><span className="soft">Flug</span><b className="num">{fmtNum(beat.flight, 0)} ms</b></li><li><span className="soft">Größte Kraft</span><b className="num">{fmtNum(beat.force, 1)} × Gewicht</b></li></ul></div>
            <p className="soft small">Die Kraft unter dem Fuß ist aus Boden- und Flugzeit gerechnet. Bremskraft und seitliche Kraft zeigt ein Seitenvideo nicht.</p></Card>}
        </div>}
        {best.length > 0 && <section className="panel wide-card stack"><h2>Deine besten Hebel</h2><ol className="levers">{best.map((x, i) => <li key={x.m}><span className="n" aria-hidden="true">{i + 1}</span><div className="stack" style={{ gap: 6 }}><h3>{x.tip!.goal}</h3><p>{x.tip!.text}</p><p><b>So übst du es:</b> {x.tip!.drill}</p><p className="soft small num">{SPEC[x.m].name}: {show(x.m, x.v)}, Ziel {target(x.m, g.speed)}</p></div></li>)}</ol>
          <p className="soft small">Ändere immer nur eine Sache und gib ihr drei bis vier Wochen. Bei Schmerzen hör auf und lass es ärztlich abklären.</p></section>}
        {good.length > 0 && <section className="panel wide-card stack"><h2>Das läuft gut</h2><ul className="stack" style={{ gap: 8 }}>{good.map((x) => <li key={x.m} className="row"><span className="tick"><I n="check" size={16} /></span><span>{SPEC[x.m].name}: <span className="num">{show(x.m, x.v)}</span></span></li>)}</ul></section>}
        {GROUPS.map(([k, name]) => { const l = (Object.keys(SPEC) as Metric[]).filter((m) => SPEC[m].group === k && g.values[m] !== null); return l.length > 0 && <section key={k} className="panel stack" style={{ gap: 4 }}><h2>{name}</h2>{l.map((m) => <Row key={m} m={m} g={g} rated={r.find((x) => x.m === m)} old={old?.values[m] ?? null} />)}</section>; })}
        <section className="panel wide-card stack"><h2>Neue Aufnahme</h2><p className="soft">Vergleiche alle vier bis sechs Wochen, am besten mit gleichem Tempo und gleicher Kameraposition.</p><button className="btn main" onClick={onNew}>Neues Video analysieren</button>
          {data.gaits.length > 1 && <ul>{data.gaits.map((x) => <li key={x.id}><button className="between past" aria-current={x.id === g.id || undefined} onClick={() => pick(x.id)}><span>{fmtDay(x.date)} {x.date.slice(0, 4)}</span><span className="num">{grade(rate(x)) !== null ? `${fmtNum(grade(rate(x))!, 1)} von 5` : 'ohne Note'}</span></button></li>)}</ul>}
          {sure ? <div className="row wrap"><button className="btn bad" onClick={() => send('DELETE', `/gaits/${g.id}`, undefined, 'Die Analyse ist gelöscht.')}>Endgültig löschen</button><button className="btn line" onClick={() => setSure(false)}>Behalten</button></div> : <button className="btn bad line" onClick={() => setSure(true)}>Diese Analyse löschen</button>}</section>
        <details className="panel wide-card about"><summary><h2>So genau ist die Messung</h2><I n="down" /></summary><div className="stack">
          <p>Die Erkennung findet 33 Punkte am Körper. Winkel können um einige Grad abweichen, die Bodenzeit um etwa 10 bis 25 ms. Vergleiche deshalb vor allem deine eigenen Aufnahmen miteinander.</p>
          <p>Die Abstände in Zentimetern sind aus deiner Körpergröße hochgerechnet. Die Zielbereiche sind Orientierung für lockeres bis zügiges Dauerlauftempo, keine Grenzwerte.</p>
          <ul className="stack" style={{ gap: 6 }}>{SOURCES.map(([t, u]) => <li key={u}><a href={u} target="_blank" rel="noreferrer">{t}</a></li>)}</ul></div></details>
      </div>
    </>
  );
}
const target = (m: Metric, speed: number | null) => { const { good: [a, b] } = range(m, speed); const s = SPEC[m]; return (!s.low ? `bis ${show(m, b)}` : !s.high ? `ab ${show(m, a)}` : `${fmtNum(a, 0)} bis ${show(m, b)}`).replace(/,0(?!\d)/g, '').replace(/-/g, '−'); };

function Stars({ v, delay = 0 }: { v: number; delay?: number }) {
  const n = Math.round(v * 2) / 2; const id = `st${n * 2}`; const d = 'M8 .9l2.2 4.6 5 .7-3.6 3.5.9 5L8 12.3l-4.5 2.4.9-5L.8 6.2l5-.7z';
  return <motion.svg viewBox="0 0 88 16" width={88} height={16} role="img" aria-label={`${fmtNum(n, 1)} von 5 Sternen`} initial={{ opacity: 0, x: 10 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }} transition={{ delay }}>
    <defs><clipPath id={id}><rect width={n * 18 - (n % 1 ? 1 : 0)} height={16} /></clipPath></defs>{[0, 1, 2, 3, 4].map((i) => <path key={i} d={d} transform={`translate(${i * 18} 0)`} fill="#ffffff2e" />)}
    <g clipPath={`url(#${id})`}>{[0, 1, 2, 3, 4].map((i) => <path key={i} d={d} transform={`translate(${i * 18} 0)`} fill="#ffc94d" />)}</g></motion.svg>;
}
const HUE = ['#12c878', '#35d07f', '#8fd14f', '#e6cf3f', '#f2b544', '#f28a44', '#f2604f'];
const Classes = ({ v }: { v: (typeof CLASSES)[number] }) => <ol className="classes" aria-label={`Klasse ${v}`}>{CLASSES.map((c, i) => <li key={c} aria-hidden="true" className={c === v ? 'on' : ''}><motion.span initial={{ width: 40 }} whileInView={{ width: `${34 + i * 8}%` }} viewport={{ once: true }} transition={{ duration: 0.7, delay: 0.15 + i * 0.05, ease: [0.16, 0.8, 0.3, 1] }} style={{ background: HUE[i] }}>{c}</motion.span>{c === v && <b>Du</b>}</li>)}</ol>;
function Beat({ share }: { share: number }) {
  const c = 2 * Math.PI * 50; const p = Math.round(share * 100);
  return <div className="ring" role="img" aria-label={`${p} Prozent am Boden, ${100 - p} Prozent im Flug`}><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="50" fill="none" stroke="#1ba4e6" strokeWidth="9" /><motion.circle cx="60" cy="60" r="50" fill="none" stroke="#ffb84d" strokeWidth="9" transform="rotate(-90 60 60)" strokeDasharray={c} initial={{ strokeDashoffset: c }} whileInView={{ strokeDashoffset: c * (1 - share) }} viewport={{ once: true }} transition={{ duration: 1.1 }} /></svg><div aria-hidden="true"><span className="big-n" style={{ fontSize: '1.9rem' }}>{p} %</span><span className="small soft">Boden</span></div></div>;
}

function Row({ m, g, rated, old }: { m: Metric; g: Gait; rated?: Rated; old: number | null }) {
  const s = SPEC[m]; const v = g.values[m]!; const { good, outer: [lo, hi] } = range(m, g.speed); const at = (x: number) => Math.max(0, Math.min(100, ((x - lo) / (hi - lo)) * 100)); const c = rated ? tone(rated.score) : 'var(--soft)';
  const from = s.low ? good[0] : lo; const to = s.high ? good[1] : hi; const diff = old === null ? null : v - old;
  return <details className="metric"><summary><Runner m={m} /><div>
    <div className="between"><h3>{s.name}</h3><I n="down" size={18} /></div>
    <p className="val"><Count v={v} digits={s.digits} />{s.unit === '°' ? '°' : <small>{s.unit}</small>}{m === 'foot' && <small>{strike(v)}</small>}</p>
    <div className="gauge" role="img" aria-label={`Zielbereich ${target(m, g.speed)}`}><i style={{ left: `${at(from)}%`, width: `${at(to) - at(from)}%` }} /><motion.b style={{ background: c }} initial={{ left: '0%' }} whileInView={{ left: `${at(v)}%` }} viewport={{ once: true }} transition={{ duration: 0.9, ease: [0.16, 0.8, 0.3, 1] }} /></div>
    <p className="soft small num">Ziel {target(m, g.speed)}{diff !== null && `, zuletzt ${show(m, old!)}`}</p></div></summary>
    <div className="stack" style={{ gap: 6 }}><p>{s.what}</p><p className="soft">{s.why}</p>{m === 'contact' && g.fps < MIN_FPS && <p>Dein Video hat {g.fps} Bilder pro Sekunde. Der Wert ist deshalb nur grob und zählt nicht zur Note. Nimm beim nächsten Mal in Zeitlupe auf.</p>}{rated?.tip && <p><b>{rated.tip.goal}</b> {rated.tip.drill}</p>}</div></details>;
}

const CHAIN: [number, number][] = [[0, 1], [1, 2], [2, 3], [1, 4], [4, 5], [5, 6], [7, 8]];
const CALL: Record<Moment, [Metric, number][]> = { land: [['shank', 5], ['kneeIn', 5], ['foot', 8]], mid: [['kneeMid', 5], ['lean', 1]], push: [['hip', 4], ['elbow', 2]] };
/** Drei Standbilder mit eingezeichneten Achsen */
function Film({ g, profile }: { g: Gait; profile: string }) {
  const [k, setK] = useState<Moment>('land'); const i = MOMENTS.indexOf(k); const [ratio, setRatio] = useState(0.75); const W = 300; const H = W / ratio; const p = g.joints[k].map(([x, y]) => [x * W, y * H] as const);
  const notes = CALL[k].filter(([m]) => g.values[m] !== null).slice(0, 2);
  return <section className="panel film wide-card"><div className="frame" style={{ aspectRatio: ratio }}>
    <img src={`/api/profiles/${profile}/gaits/${g.id}`} alt={`Standbild: ${MOMENT[k]}`} style={{ left: `${-i * 100}%` }} onLoad={(e) => setRatio(e.currentTarget.naturalWidth / 3 / e.currentTarget.naturalHeight)} />
    <svg key={k} viewBox={`0 0 ${W} ${H}`} fill="none" strokeLinecap="round" aria-hidden="true">
      <path d={`M${p[4][0]} ${p[4][1] - H * 0.3}V${H * 0.97}`} stroke="#ffb84d" strokeWidth={1.6} strokeDasharray="5 6" />
      {CHAIN.map(([a, b], n) => <motion.path key={n} d={`M${p[a].join(' ')}L${p[b].join(' ')}`} stroke="#7ad3ff" strokeWidth={3.2} initial={{ pathLength: 0, opacity: 0 }} animate={{ pathLength: 1, opacity: 1 }} transition={{ delay: 0.1 + n * 0.06, duration: 0.35 }} />)}
      {p.map((q, n) => <motion.circle key={n} cx={q[0]} cy={q[1]} r={4} fill="#fff" stroke="#0b3b66" strokeWidth={1.5} initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.15 + n * 0.05 }} />)}</svg>
    {notes.map(([m, j], n) => <motion.span key={k + m} className="callout num" style={{ top: `${Math.min(88, Math.max(6, (p[j][1] / H) * 100 + (n && notes[0][1] === j ? 15 : 0)))}%`, ...(p[j][0] > W * 0.55 ? { left: 10 } : { right: 10 }) }} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.5 + n * 0.12 }}><small>{SHORT[m]}</small>{show(m, g.values[m]!)}</motion.span>)}
  </div><Seg label="Moment im Schritt" value={k} onChange={setK} options={MOMENTS.map((x) => [x, MOMENT[x]])} /></section>;
}
const SHORT: Partial<Record<Metric, string>> = { shank: 'Schienbein', kneeIn: 'Knie', foot: 'Fuß', kneeMid: 'Knie', lean: 'Vorlage', hip: 'Bein nach hinten', elbow: 'Ellenbogen' };

// ---------- Aufnahme ----------
const HOW: [string, string][] = [
  ['Genau von der Seite', 'Handy quer zur Laufrichtung, auf Hüfthöhe, fest aufgestellt. 3 bis 4 m Abstand.'],
  ['Zeitlupe einschalten', 'Am besten 120 oder 240 Bilder pro Sekunde. Erst damit wird die Bodenzeit genau.'],
  ['Ganzer Körper im Bild', 'Von Kopf bis Fuß, nichts vor den Beinen. Enge Kleidung und helles Licht helfen.'],
  ['Mindestens 5 Sekunden laufen', 'Lauf dich vorher 6 bis 10 Minuten im gewohnten Tempo ein. Auf dem Laufband klappt es am besten.'],
];
function Record({ onDone, onCancel }: { onDone: () => void; onCancel?: () => void }) {
  const { data, setData, toast } = useData(); const [file, setFile] = useState<File | null>(null); const [video, setVideo] = useState<HTMLVideoElement | null>(null); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => () => { if (video) URL.revokeObjectURL(video.src); }, [video]);
  const pickFile = async (f?: File) => {
    if (!f) return; setErr(''); setBusy(true);
    try { const { openVideo } = await import('../lib/pose.ts'); setVideo(await openVideo(f)); setFile(f); } catch (e) { setErr(e instanceof GaitError ? e.message : 'Das Video ließ sich nicht öffnen. Prüfe deine Verbindung und versuch es noch einmal.'); }
    setBusy(false);
  };
  if (video && file) return <Setup key={video.src} file={file} video={video} onBack={() => { setVideo(null); setFile(null); }} onSave={async (body) => { setData(await call<ProfileData>('POST', `profiles/${data.profile.id}/gaits`, body)); toast('Deine Analyse ist fertig.'); onDone(); }} />;
  return <><Headline over="Laufstil" a="Film dich beim Laufen." b="Die App misst deine Haltung." />
    <div className="grid"><section className="panel stack wide-card"><h2>So gelingt die Aufnahme</h2><ol className="levers">{HOW.map(([a, b], i) => <li key={a}><span className="n" aria-hidden="true">{i + 1}</span><div><h3>{a}</h3><p className="soft">{b}</p></div></li>)}</ol>
      <label className="btn main" style={{ cursor: 'pointer' }}>{busy ? 'Video wird geöffnet …' : 'Video auswählen'}<input type="file" accept="video/*" disabled={busy} onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = ''; }} style={{ position: 'absolute', opacity: 0, width: 1, height: 1 }} /></label>
      {onCancel && <button className="btn line" onClick={onCancel}>Zurück zur letzten Analyse</button>}{err && <p className="err" role="alert">{err}</p>}
      <p className="soft small">Das Video wird auf deinem Gerät ausgewertet und nicht hochgeladen. Gespeichert werden nur die Messwerte und drei Standbilder, geschützt durch euer Familienpasswort.</p></section></div></>;
}

const SPEEDS: [string, string][] = [['auto', 'Automatisch'], ['1', 'Nein'], ['2', '2×'], ['4', '4×'], ['8', '8×']];
function Setup({ file, video, onBack, onSave }: { file: File; video: HTMLVideoElement; onBack: () => void; onSave: (b: unknown) => Promise<void> }) {
  const { data } = useData(); const h = data.profile.height_cm; const canvas = useRef<HTMLCanvasElement>(null); const [t, setT] = useState(0); const [crop, setCrop] = useState<Crop | null>(null);
  const [slow, setSlow] = useState('auto'); const [speed, setSpeed] = useState(''); const [cadence, setCadence] = useState(''); const [share, setShare] = useState<number | null>(null); const [err, setErr] = useState('');
  const from = useRef<[number, number] | null>(null); const abort = useRef<AbortController | null>(null); const wanted = useRef(0); const seeking = useRef(false);
  useEffect(() => () => abort.current?.abort(), []);
  const paint = () => { const c = canvas.current; if (!c) return; const k = Math.min(1, 900 / Math.max(video.videoWidth, video.videoHeight)); c.width = video.videoWidth * k; c.height = video.videoHeight * k; c.getContext('2d')!.drawImage(video, 0, 0, c.width, c.height); };
  // Beim Ziehen am Regler nur das jeweils letzte Bild holen
  const jump = async (x: number) => { setT(x); wanted.current = x; if (seeking.current) return; seeking.current = true; const { seek } = await import('../lib/pose.ts'); try { let done = -1; while (done !== wanted.current) { done = wanted.current; await seek(video, done); paint(); } } catch (e) { setErr((e as Error).message); } seeking.current = false; };
  useEffect(() => { jump(Math.min(video.duration * 0.1, 1)); /* erstes Bild */   }, [video]);
  const spot = (e: PointerEvent): [number, number] => { const b = e.currentTarget.getBoundingClientRect(); const f = (v: number) => Math.max(0, Math.min(1, v)); return [f((e.clientX - b.left) / b.width), f((e.clientY - b.top) / b.height)]; };
  const drag = (e: PointerEvent) => { if (!from.current) return; const [x, y] = spot(e); const [a, b] = from.current; setCrop({ x: Math.min(a, x), y: Math.min(b, y), w: Math.abs(x - a), h: Math.abs(y - b) }); };
  const drop = () => { from.current = null; setCrop((c) => (c && c.w > 0.1 && c.h > 0.15 ? c : null)); };
  const start = async () => {
    const v = parseNum(speed); const c = parseNum(cadence);
    if (Number.isNaN(v) || (v !== null && (v < 4 || v > 30))) return setErr('Das Tempo muss zwischen 4 und 30 km/h liegen.'); if (Number.isNaN(c) || (c !== null && (c < 120 || c > 240))) return setErr('Die Schrittfrequenz muss zwischen 120 und 240 liegen.');
    setErr(''); setShare(0); scrollTo({ top: 0, behavior: 'smooth' }); abort.current = new AbortController(); let lock: any = null; try { lock = await (navigator as any).wakeLock?.request('screen'); } catch { /* Bildschirm bleibt dann nicht an */ }
    try {
      const { analyzeVideo } = await import('../lib/pose.ts');
      const a = await analyzeVideo(video, file, { heightCm: h, speed: v, cadence: c, slow: slow === 'auto' ? 'auto' : +slow, start: t, crop, signal: abort.current.signal, onFrame: (s, src, p) => { setShare(s); if (canvas.current) trace(canvas.current, src, p); } });
      await onSave({ result: a.result, joints: a.joints, image: a.sprite });
    } catch (e) { if ((e as Error).name !== 'AbortError') { console.error(e); setErr(e instanceof GaitError || e instanceof ApiError ? e.message : 'Die Auswertung hat nicht geklappt. Lade die App neu und versuch es noch einmal.'); } setShare(null); jump(wanted.current); }
    lock?.release?.();
  };
  const run = share !== null;
  return <><Headline over="Laufstil" a={run ? 'Deine Schritte werden vermessen.' : 'Passt der Ausschnitt?'} b={run ? 'Lass die App offen.' : 'Dann kann es losgehen.'} />
    <div className="grid"><section className="panel stack wide-card">
      <div className="stage"><div className="hold" style={{ touchAction: 'none' }} onPointerDown={(e) => { if (run) return; e.currentTarget.setPointerCapture(e.pointerId); from.current = spot(e); }} onPointerMove={drag} onPointerUp={drop} onPointerCancel={drop}><canvas ref={canvas} aria-label="Vorschau des Videos" role="img" />
        {!run && crop && <i style={{ left: `${crop.x * 100}%`, top: `${crop.y * 100}%`, width: `${crop.w * 100}%`, height: `${crop.h * 100}%` }} />}</div></div>
      <AnimatePresence mode="wait" initial={false}>{run ? <motion.div key="run" className="stack" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
        <div className="bar" role="progressbar" aria-label="Fortschritt" aria-valuenow={Math.round(share * 100)}><i style={{ width: `${share * 100}%`, background: '#7ad3ff' }} /></div><p className="soft num">{share === 0 ? 'Die Erkennung wird geladen. Beim ersten Mal sind das bis zu 25 MB.' : share >= 1 ? 'Wird gespeichert …' : `${Math.round(share * 100)} % ausgewertet`}</p>
        <button className="btn line" onClick={() => { abort.current?.abort(); }}>Abbrechen</button></motion.div>
        : <motion.div key="set" className="stack" style={{ gap: 18 }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="between"><p className="soft small">{crop ? 'Nur der markierte Bereich wird ausgewertet.' : 'Mehrere Personen oder Bilder im Video? Zieh einen Rahmen um die richtige.'}</p>{crop && <button className="pill" onClick={() => setCrop(null)}>Ganzes Bild</button>}</div>
          {video.duration > 5 && <label className="zoom"><span className="soft small num">Ab {fmtNum(t, 1)} s</span><input type="range" min={0} max={Math.max(0, video.duration - 3)} step={0.1} value={t} onChange={(e) => jump(+e.target.value)} /></label>}
          <div className="field"><span>Zeitlupe</span><Seg label="Zeitlupe" value={slow} onChange={setSlow} options={SPEEDS} /><small>Automatisch erkennt sie an deiner Schrittfrequenz.</small></div>
          <div className="pair" style={{ alignItems: 'start' }}><Field label="Tempo in km/h" hint="Freiwillig, passt die Zielwerte an"><input inputMode="decimal" value={speed} onChange={(e) => setSpeed(e.target.value)} placeholder="10,5" /></Field><Field label="Schritte/min laut Uhr" hint="Freiwillig, macht Zeitlupen genauer"><input inputMode="numeric" value={cadence} onChange={(e) => setCadence(e.target.value)} placeholder="168" /></Field></div>
          {!h && <p className="small">In deinem Profil fehlt die Körpergröße. Die Werte in Zentimetern rechnen deshalb mit 175 cm.</p>}
          <button className="btn main" onClick={start}>Analyse starten</button><button className="btn line" onClick={onBack}>Anderes Video</button></motion.div>}</AnimatePresence>
      {err && <p className="err" role="alert">{err}</p>}</section></div></>;
}

const BONES = [[11, 12], [23, 24], [11, 23], [12, 24], [11, 13], [13, 15], [12, 14], [14, 16], [23, 25], [25, 27], [24, 26], [26, 28], [27, 29], [29, 31], [28, 30], [30, 32]];
function trace(c: HTMLCanvasElement, src: HTMLCanvasElement, p: Pt[] | null) {
  if (c.width !== src.width || c.height !== src.height) { c.width = src.width; c.height = src.height; }
  const g = c.getContext('2d')!; g.drawImage(src, 0, 0); if (!p) return; const u = c.height / 300;
  g.lineCap = 'round'; g.lineWidth = 2.4 * u; g.strokeStyle = '#7ad3ff'; g.shadowColor = '#2aa8ff'; g.shadowBlur = 8 * u; g.beginPath(); for (const [a, b] of BONES) { g.moveTo(p[a][0], p[a][1]); g.lineTo(p[b][0], p[b][1]); } g.stroke(); g.shadowBlur = 0;
  g.fillStyle = '#fff'; for (const j of new Set(BONES.flat())) { g.beginPath(); g.arc(p[j][0], p[j][1], 2.2 * u, 0, 7); g.fill(); }
}
