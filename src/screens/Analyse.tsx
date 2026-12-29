import { useMemo, useState } from 'react';
import { addDays, diffDays, fmtDay } from '../../shared/dates.ts';
import { fmtDuration, fmtNum, formCurve, insights, weeklyVolume } from '../../shared/metrics.ts';
import { SPORT_NAME, SPORTS, type Sport } from '../../shared/types.ts';
import { FormChart, VolumeChart } from '../ui/charts.tsx';
import { color, Seg, useData } from '../ui/kit.tsx';

export function Analyse() {
  const { data, today, openSettings } = useData();
  const [range, setRange] = useState<'6' | '12' | '26'>('12'); const [sport, setSport] = useState<Sport | 'all'>('all'); const [n, setN] = useState(15);
  const acts = data.activities; const weeks = +range; const from = addDays(today, -7 * weeks + 1);
  const vol = useMemo(() => weeklyVolume(acts, today, weeks), [acts, today, weeks]);
  const form = useMemo(() => formCurve(acts, data.profile, today, weeks * 7), [acts, data.profile, today, weeks]);
  const tips = useMemo(() => insights(acts, data.profile, today), [acts, data.profile, today]);
  if (!acts.length) return <><div className="page-head"><h1>Analyse</h1></div><div className="panel stack" style={{ marginTop: 14 }}><h2>Noch keine Trainings</h2><p className="soft">Verbinde Garmin, dann erscheinen hier Umfang, Form und alle Einheiten der letzten Monate. Zwift-Fahrten kommen über Garmin mit oder als Datei.</p><button className="btn main" onClick={openSettings}>Daten verbinden</button></div></>;
  const inR = acts.filter((a) => a.date >= from);
  const list = inR.filter((a) => sport === 'all' || a.sport === sport);
  const planned = data.sessions.filter((s) => s.date >= from && s.date < today && s.slot !== 'race'); const done = planned.filter((s) => s.status === 'done').length;
  const cur = form.at(-1);
  return (
    <>
      <div className="page-head" style={{ paddingBottom: 18 }}><h1>Analyse</h1></div>
      <Seg label="Zeitraum" value={range} onChange={(v) => { setRange(v); setN(15); }} options={[['6', '6 Wochen'], ['12', '12 Wochen'], ['26', '26 Wochen']]} />
      {!!tips.length && <section className="section" style={{ paddingTop: 26 }}><ul className="stack">{tips.map((t, i) => <li key={t} style={i ? undefined : { fontSize: '1.2rem', fontWeight: 550, lineHeight: 1.35 }} className={i ? 'soft' : ''}>{t}</li>)}</ul></section>}
      <section className="section" style={{ paddingTop: 28 }}><dl className="stats num">
        <div className="stat"><dt>Trainingszeit</dt><dd>{fmtNum(inR.reduce((t, a) => t + a.seconds, 0) / 3600, 0)} <small>h</small></dd></div>
        <div className="stat"><dt>Einheiten</dt><dd>{inR.length}</dd></div>
        <div className="stat"><dt>Zwift</dt><dd>{fmtNum(inR.filter((a) => a.source === 'zwift').reduce((t, a) => t + (a.meters ?? 0), 0) / 1000, 0)} <small>km</small></dd></div>
        {planned.length > 0 && <div className="stat"><dt>Plan erfüllt</dt><dd>{Math.round((done / planned.length) * 100)} <small>%</small></dd></div>}
      </dl></section>
      <section className="section"><header><h2>Stunden pro Woche</h2></header><div className="panel"><VolumeChart weeks={vol} /></div></section>
      {form.length > 13 && cur && <section className="section"><header><h2>Fitness und Ermüdung</h2></header><div className="panel stack"><FormChart days={form} /><p className="soft small">Berechnet aus Dauer und Leistung oder Puls. Liegt die Ermüdung klar über der Fitness, brauchst du Erholung. Aktuelle Form: {cur.form >= 0.5 ? '+' : cur.form <= -0.5 ? '−' : ''}{fmtNum(Math.abs(cur.form), 0)}.{diffDays(acts.at(-1)!.date, today) < 60 ? ' Die Werte sind erst nach etwa sechs Wochen Daten aussagekräftig.' : ''}</p></div></section>}
      <section className="section"><header><h2>Trainings</h2><select aria-label="Sportart filtern" value={sport} onChange={(e) => { setSport(e.target.value as any); setN(15); }} style={{ background: 'var(--surface)', border: 0, borderRadius: 12, minHeight: 40, padding: '0 12px' }}><option value="all">Alle</option>{[...SPORTS, 'other' as const].map((s) => <option key={s} value={s}>{SPORT_NAME[s]}</option>)}</select></header>
        <ul>{list.slice(0, n).map((a) => <li key={a.id} className="act" style={color(a.sport)}><i /><div style={{ minWidth: 0 }}><div className="ellipsis" style={{ fontWeight: 550 }}>{a.name}</div>
          <div className="soft small num">{[fmtDay(a.date), a.source === 'zwift' && 'Zwift', a.hr_avg && `Puls ${a.hr_avg}`, a.power_avg && `${a.power_avg} W`].filter(Boolean).join(', ')}</div></div>
          <div className="num" style={{ textAlign: 'right' }}>{fmtDuration(a.seconds)}<div className="soft small">{a.meters ? (a.sport === 'swim' ? `${fmtNum(a.meters, 0)} m` : `${fmtNum(a.meters / 1000)} km`) : ''}</div></div></li>)}</ul>
        {!list.length && <p className="soft">In diesem Zeitraum gibt es keine Einheit dieser Sportart.</p>}
        {list.length > n && <button className="btn fill" style={{ marginTop: 12 }} onClick={() => setN(n + 30)}>Mehr anzeigen</button>}</section>
    </>
  );
}
