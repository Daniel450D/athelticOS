import { motion, useScroll, useTransform, type MotionValue } from 'motion/react';
import { useRef, useState } from 'react';
import { addDays, diffDays, fmtLong } from '../../shared/dates.ts';
import { RACE_DIST, RACE_NAME, type Priority, type Race, type RaceType } from '../../shared/types.ts';
import { Big, Count, Headline } from '../ui/glass.tsx';
import { Field, Seg, Sheet, useData } from '../ui/kit.tsx';

const PRIO: Record<Priority, string> = { A: 'Hauptziel', B: 'Zwischenziel', C: 'Aus dem Training' };

/** Karten stapeln sich beim Scrollen: das nächste Rennen schiebt sich über das vorige. */
function Card({ r, i, n, progress, today, start, onOpen }: { start: string; r: Race; i: number; n: number; progress: MotionValue<number>; today: string; onOpen: () => void }) {
  const scale = useTransform(progress, [i / n, 1], [1, 1 - (n - 1 - i) * 0.05]); const d = diffDays(today, r.date); const way = Math.min(1, Math.max(0, diffDays(start, today) / Math.max(1, diffDays(start, r.date))));
  return <li className="pinned" style={{ top: 24 + i * 14 }}><motion.button className="race" style={{ scale }} onClick={onOpen}>
    <span className="between" style={{ alignItems: 'start' }}><span><span style={{ fontSize: '1.1rem', fontWeight: 500, display: 'block' }}>{r.name}</span><span className="soft">{fmtLong(r.date)}{r.location ? `, ${r.location}` : ''}</span></span><span className="pill">{PRIO[r.priority]}</span></span>
    <span className="num"><Big unit={d === 1 ? 'Tag' : 'Tage'}><Count v={d} /></Big></span>
    <span><span className="between small" style={{ marginBottom: 7 }}><span>{RACE_NAME[r.type]}</span><span className="soft">{r.goal ? `Ziel ${r.goal}` : RACE_DIST[r.type]}</span></span><span className="bar"><motion.i initial={{ scaleX: 0 }} animate={{ scaleX: way }} transition={{ delay: 0.5, duration: 0.9, ease: [0.16, 0.8, 0.3, 1] }} /></span><span className="soft small" style={{ display: 'block', marginTop: 7 }}>{Math.round(way * 100)} % der Vorbereitung liegen hinter dir</span></span>
  </motion.button></li>;
}

export function Races() {
  const { data, today } = useData(); const [edit, setEdit] = useState<Race | 'new' | null>(null);
  const list = useRef<HTMLUListElement>(null); const { scrollYProgress } = useScroll({ target: list, offset: ['start 24px', 'end end'] });
  const next = data.races.filter((r) => r.date >= today); const past = data.races.filter((r) => r.date < today).reverse();
  return (
    <>
      <Headline over="Wettkämpfe" a={next[0] ? `${diffDays(today, next[0].date)} ${diffDays(today, next[0].date) === 1 ? 'Tag' : 'Tage'} bis ${next[0].name}.` : 'Noch kein Ziel.'} b={next[0] ? (next[0].goal ? `Das Ziel ist ${next[0].goal}.` : next.length > 1 ? `Danach: ${next[1].name}.` : `${PRIO[next[0].priority]} der Saison.`) : 'Trag deinen Wettkampf ein.'} />
      {next.length > 0 && <button className="btn main" onClick={() => setEdit('new')}>Wettkampf eintragen</button>}
      {!next.length && <div className="panel stack" style={{ marginTop: 14 }}><h2>Worauf trainierst du?</h2><p className="soft">Trage einen oder mehrere Wettkämpfe ein. Der Plan baut sich darauf auf, mit Tapering vor jedem Hauptziel.</p><button className="btn main" onClick={() => setEdit('new')}>Wettkampf eintragen</button></div>}
      <ul className="stack" ref={list} style={{ marginTop: 18, paddingBottom: next.length > 1 ? `${Math.min(45, next.length * 15)}vh` : 0 }}>{next.map((r, i) => <Card key={r.id} r={r} i={i} n={next.length} progress={scrollYProgress} today={today} start={data.profile.cycle_start} onOpen={() => setEdit(r)} />)}</ul>
      {!!past.length && <section className="section"><header><h2>Geschafft</h2></header><ul className="list">{past.map((r) => <li key={r.id}><button className="between" style={{ width: '100%', minHeight: 44 }} onClick={() => setEdit(r)}><span>{r.name}</span><span className="soft">{fmtLong(r.date).split(', ')[1]} {r.date.slice(0, 4)}</span></button></li>)}</ul></section>}
      <Sheet open={!!edit} title={edit === 'new' || !edit ? 'Neuer Wettkampf' : 'Wettkampf bearbeiten'} onClose={() => setEdit(null)}>{edit && <Form key={edit === 'new' ? 'new' : edit.id} r={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}</Sheet>
    </>
  );
}

function Form({ r, onClose }: { r: Race | null; onClose: () => void }) {
  const { data, today, send } = useData();
  const [f, set] = useState({ name: r?.name ?? '', date: r?.date ?? '', type: r?.type ?? ('olympic' as RaceType), location: r?.location ?? '', goal: r?.goal ?? '' });
  const [prio, setPrio] = useState<Priority>(r?.priority ?? (data.races.some((x) => x.priority === 'A' && x.date >= today) ? 'B' : 'A')); const [busy, setBusy] = useState(false); const [sure, setSure] = useState(false);
  const on = (k: keyof typeof f) => (e: React.ChangeEvent<any>) => set({ ...f, [k]: e.target.value });
  const close = prio === 'A' && f.date && data.races.find((x) => x.id !== r?.id && x.priority === 'A' && Math.abs(diffDays(x.date, f.date)) < 42);
  return <form onSubmit={async (e) => { e.preventDefault(); setBusy(true); const ok = await send(r ? 'PUT' : 'POST', `/races${r ? `/${r.id}` : ''}`, { ...f, priority: prio }, 'Gespeichert. Dein Plan ist angepasst.'); setBusy(false); if (ok) onClose(); }}>
    <Field label="Name"><input value={f.name} onChange={on('name')} required maxLength={80} autoComplete="off" /></Field>
    <div className="pair"><Field label="Datum"><input type="date" value={f.date} onChange={on('date')} required min={r ? undefined : today} max={addDays(today, 800)} /></Field><Field label="Ort"><input value={f.location} onChange={on('location')} maxLength={80} placeholder="Optional" autoComplete="off" /></Field></div>
    <Field label="Distanz"><select value={f.type} onChange={on('type')}>{(Object.keys(RACE_NAME) as RaceType[]).map((t) => <option key={t} value={t}>{RACE_NAME[t]}</option>)}</select></Field>
    <div className="field"><span>Bedeutung</span><Seg label="Bedeutung" value={prio} onChange={setPrio} options={[['A', 'Hauptziel'], ['B', 'Zwischenziel'], ['C', 'Training']]} /><small>{prio === 'A' ? 'Mit Tapering davor und einer Regenerationswoche danach.' : prio === 'B' ? 'Die Woche wird etwas leichter, der Aufbau läuft weiter.' : 'Ersetzt nur die Einheit an diesem Tag.'}</small></div>
    {close && <p className="soft small">„{close.name}“ liegt weniger als sechs Wochen entfernt. Zwischen zwei Hauptzielen bleibt dann kaum Zeit für Aufbau. Ein Zwischenziel passt oft besser.</p>}
    <Field label="Zielzeit"><input value={f.goal} onChange={on('goal')} maxLength={80} placeholder="Optional, zum Beispiel 2:45 h" autoComplete="off" /></Field>
    <button className="btn main fill" disabled={busy}>Wettkampf speichern</button>
    {r && <button type="button" className="btn bad fill" disabled={busy} onClick={async () => { if (!sure) return setSure(true); if (await send('DELETE', `/races/${r.id}`, {}, 'Gelöscht. Dein Plan ist angepasst.')) onClose(); }}>{sure ? 'Wirklich löschen?' : 'Wettkampf löschen'}</button>}
  </form>;
}
