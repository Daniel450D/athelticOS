import { motion } from 'motion/react';
import { useState } from 'react';
import { addDays, fmtDay } from '../../shared/dates.ts';
import { bmi, bmiLabel, fmtNum, isAdult } from '../../shared/metrics.ts';
import { WeightChart } from '../ui/charts.tsx';
import { I } from '../ui/icons.tsx';
import { Field, parseNum, useData } from '../ui/kit.tsx';

const EDGE = [15, 18.5, 25, 30, 40]; const pos = (v: number) => ((Math.min(40, Math.max(15, v)) - 15) / 25) * 100;

export function Body() {
  const { data, today, send, toast, openSettings } = useData();
  const [kg, setKg] = useState(''); const [d, setD] = useState(today); const [busy, setBusy] = useState(false); const [all, setAll] = useState(false);
  const w = data.weights; const last = w.at(-1); const h = data.profile.height_cm; const target = data.profile.target_weight;
  const ref = last && [...w].reverse().find((x) => x.date <= addDays(last.date, -28)); const diff = last && ref ? last.kg - ref.kg : null;
  const v = last && h ? bmi(last.kg, h) : null; const adult = isAdult(data.profile.birth_year, today);
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); const n = parseNum(kg); if (!n) return toast('Bitte ein Gewicht eintragen, zum Beispiel 72,5.');
    setBusy(true); if (await send('PUT', '/weights', { date: d, kg: n }, 'Gewicht gespeichert.')) { setKg(''); setD(today); } setBusy(false);
  };
  return (
    <>
      <div className="page-head"><h1>Körper</h1></div>
      {last && <div style={{ padding: '18px 0 6px' }}><motion.p className="num wide" key={last.kg} initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} style={{ fontSize: 'clamp(4rem,22vw,7rem)', fontStretch: '84%', lineHeight: 0.95, transformOrigin: 'left bottom' }}>{fmtNum(last.kg)}<span className="soft" style={{ fontSize: '1.4rem', marginLeft: 8, letterSpacing: 0 }}>kg</span></motion.p>
        <p className="soft" style={{ marginTop: 8 }}>{fmtDay(last.date)}{diff !== null ? `, ${Math.abs(diff) < 0.1 ? 'unverändert' : `${diff > 0 ? '+' : '−'}${fmtNum(Math.abs(diff))} kg`} seit ${fmtDay(ref!.date)}` : ''}{target ? `. Noch ${fmtNum(Math.abs(last.kg - target))} kg bis zum Ziel.` : ''}</p></div>}
      <form onSubmit={save} className="panel" style={{ marginTop: 18 }}><div className="pair"><Field label="Gewicht in kg"><input inputMode="decimal" value={kg} onChange={(e) => setKg(e.target.value)} placeholder={last ? fmtNum(last.kg) : '72,5'} autoComplete="off" /></Field><Field label="Datum"><input type="date" max={today} value={d} onChange={(e) => setD(e.target.value)} required /></Field></div><button className="btn main fill" disabled={busy}>Gewicht speichern</button></form>
      <section className="section"><header><h2>BMI</h2>{v !== null && <span className="num wide" style={{ fontSize: '1.4rem', fontWeight: 600 }}>{fmtNum(v)}</span>}</header>
        {v === null ? <div className="panel stack"><p className="soft">{h ? 'Trage dein Gewicht ein, dann steht hier dein BMI.' : 'Für den BMI fehlt noch deine Größe.'}</p>{!h && <button className="btn" onClick={openSettings}>Größe eintragen</button>}</div>
          : !adult ? <p className="soft">Bei Kindern und Jugendlichen hängt die Einordnung von Alter und Geschlecht ab. Deshalb zeigt die App hier nur den Wert. Fragen dazu beantwortet die Kinderarztpraxis.</p>
          : <div className="panel"><p style={{ fontWeight: 600 }}>{bmiLabel(v)}</p><div className="scale" aria-hidden="true">{EDGE.slice(1).map((e, i) => <i key={e} className={i === 1 ? 'ok' : ''} style={{ flex: e - EDGE[i] }} />)}<motion.span className="mark" initial={{ left: '0%' }} animate={{ left: `${pos(v)}%` }} /></div><div className="ticks num" aria-hidden="true">{EDGE.slice(1, 4).map((e) => <span key={e} style={{ left: `${pos(e)}%` }}>{fmtNum(e, e % 1 ? 1 : 0)}</span>)}</div>
            <p className="soft small" style={{ marginTop: 8 }}>Einordnung nach WHO. Der BMI unterscheidet nicht zwischen Muskeln und Fett und ist bei trainierten Menschen nur ein grober Anhaltspunkt.</p></div>}</section>
      {w.length > 0 && <section className="section"><header><h2>Verlauf</h2></header>{w.length > 1 && <div className="panel"><WeightChart rows={w.slice(-180)} target={target} /></div>}
        <ul className="list" style={{ marginTop: 10 }}>{[...w].reverse().slice(0, all ? undefined : 5).map((x) => <li key={x.date} className="between num"><span>{fmtDay(x.date)} {x.date.slice(0, 4)}{x.source === 'garmin' ? <span className="soft">, Garmin</span> : ''}</span><span className="row"><b>{fmtNum(x.kg)} kg</b><button className="icon-btn soft" aria-label={`Eintrag vom ${fmtDay(x.date)} löschen`} onClick={() => send('DELETE', `/weights/${x.date}`, {}, 'Eintrag gelöscht.')}><I n="trash" size={18} /></button></span></li>)}</ul>
        {w.length > 5 && !all && <button className="btn fill" onClick={() => setAll(true)}>Alle {w.length} Einträge zeigen</button>}</section>}
    </>
  );
}
