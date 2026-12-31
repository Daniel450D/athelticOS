import { useMemo, useState } from 'react';
import { addDays, diffDays, fmtDay } from '../../shared/dates.ts';
import { fmtDuration, fmtNum, formCurve, insights, weeklyVolume } from '../../shared/metrics.ts';
import { SPORT_NAME, SPORTS, type Sport } from '../../shared/types.ts';
import { MUSCLE_NAME, muscleHours, muscleLevels, LEVELS, type Muscle } from '../../shared/muscles.ts';
import { Big, Card, Count, Headline, MuscleMap } from '../ui/glass.tsx';
import { StrideCard } from './Stride.tsx';
import { FormChart, VolumeChart } from '../ui/charts.tsx';
import { color, Seg, useData } from '../ui/kit.tsx';

export function Analyse() {
  const { data, today, openSettings } = useData();
  const [range, setRange] = useState<'6' | '12' | '26'>('12'); const [sport, setSport] = useState<Sport | 'all'>('all'); const [n, setN] = useState(15);
  const acts = data.activities; const weeks = +range; const from = addDays(today, -7 * weeks + 1);
  const vol = useMemo(() => weeklyVolume(acts, today, weeks), [acts, today, weeks]);
  const form = useMemo(() => formCurve(acts, data.profile, today, weeks * 7), [acts, data.profile, today, weeks]);
  const tips = useMemo(() => insights(acts, data.profile, today), [acts, data.profile, today]);
  if (!acts.length) return <><Headline over="Analyse" a="Noch keine Trainings." b="Verbinde deine Daten." /><div className="panel stack"><p className="soft">Verbinde Garmin, dann erscheinen hier Umfang, Form und alle Einheiten der letzten Monate. Zwift-Fahrten kommen über Garmin mit oder als Datei.</p><button className="btn main" onClick={openSettings}>Daten verbinden</button></div><div style={{ marginTop: 12 }}><StrideCard /></div></>;
  const inR = acts.filter((a) => a.date >= from);
  const list = inR.filter((a) => sport === 'all' || a.sport === sport);
  const planned = data.sessions.filter((s) => s.date >= from && s.date >= data.profile.cycle_start && s.date < today && s.slot !== 'race'); const done = planned.filter((s) => s.status === 'done').length;
  const cur = form.at(-1);
  const mh = muscleHours(acts, addDays(today, -27)); const ml = muscleLevels(mh);
  const strong = (Object.keys(mh) as Muscle[]).sort((a, b) => mh[b] - mh[a])[0];
  const total = inR.reduce((t, a) => t + a.seconds, 0) / 3600; const split = SPORTS.map((s) => ({ s, h: inR.filter((a) => a.sport === s).reduce((t, a) => t + a.seconds, 0) / 3600 })).sort((a, b) => b.h - a.h);
  const [say, ...more] = tips; const first = acts.at(-1)!.date; const zwift = acts.filter((a) => a.source === 'zwift');
  return (
    <>
      <Headline over={`Analyse, letzte ${range} Wochen`} a={`${fmtNum(total, 0)} Stunden trainiert.`} b={split[0].h ? `Am meisten: ${SPORT_NAME[split[0].s]}.` : undefined} facts={[`${inR.length} Einheiten`, planned.length > 0 && `Plan zu ${Math.round((done / planned.length) * 100)} % erfüllt`]} />
      <div style={{ marginBottom: 12 }}><Seg label="Zeitraum" value={range} onChange={(v) => { setRange(v); setN(15); }} options={[['6', '6 Wochen'], ['12', '12 Wochen'], ['26', '26 Wochen']]} /></div>
      <div className="grid">
        {say && <section className="panel wide-card stack" style={{ gap: 6 }}><p style={{ fontSize: '1.15rem', lineHeight: 1.35, letterSpacing: '-.01em' }}>{say}</p>{more.map((m) => <p key={m} className="soft">{m}</p>)}</section>}
        <Card title="Stunden pro Woche" pill={`${range} Wochen`}><Big unit="h im Schnitt"><Count v={total / weeks} digits={1} /></Big><VolumeChart weeks={vol} /></Card>
        <Card title="Muskelkarte, letzte 28 Tage" pill="4 Wochen" foot="Geschätzt aus Sportart und Dauer, nicht gemessen.">
          <div><Big>{MUSCLE_NAME[strong]}</Big><p className="soft">am stärksten belastet</p></div><MuscleMap levels={ml} />
          <div className="legend">{LEVELS.slice(1).map((l) => <span key={l.name} style={{ '--c': l.color } as React.CSSProperties}><i />{l.name}</span>)}</div></Card>
        {form.length > 13 && cur && <Card wide title="Fitness und Ermüdung" foot={diffDays(first, today) < 60 ? 'Die Werte sind erst nach etwa sechs Wochen Daten aussagekräftig.' : 'Berechnet aus Dauer und Leistung oder Puls.'}><Big unit="Fitness"><Count v={cur.fitness} /></Big><FormChart days={form} /></Card>}
        <StrideCard />
        <Card title="Garmin Connect" pill={data.connection ? (data.connection.status === 'ok' ? 'Live' : 'Gestört') : 'Offen'} live={data.connection?.status === 'ok'} foot={`Erstes Training: ${fmtDay(first)} ${first.slice(0, 4)}`}><Big unit="Tage mit Daten"><Count v={new Set(acts.map((a) => a.date)).size} /></Big></Card>
        <Card title="Zwift" pill={zwift.length ? 'Verbunden' : 'Offen'} live={zwift.length > 0} foot={zwift.length ? `${zwift.length} Einheiten, zuletzt ${fmtDay(zwift[0].date)}` : 'Kommt über Garmin oder als FIT-Datei.'}><Big unit="km"><Count v={zwift.reduce((t, a) => t + (a.meters ?? 0), 0) / 1000} /></Big></Card>
      </div>
      <section className="section"><div className="panel"><header className="between" style={{ marginBottom: 8 }}><h2>Trainings</h2><select aria-label="Sportart filtern" value={sport} onChange={(e) => { setSport(e.target.value as any); setN(15); }} style={{ background: 'var(--solid)', border: 0, borderRadius: 12, minHeight: 40, padding: '0 12px' }}><option value="all">Alle</option>{[...SPORTS, 'other' as const].map((s) => <option key={s} value={s}>{SPORT_NAME[s]}</option>)}</select></header>
        <ul>{list.slice(0, n).map((a) => <li key={a.id} className="act" style={color(a.sport)}><i /><div style={{ minWidth: 0 }}><div className="ellipsis" style={{ fontWeight: 550 }}>{a.name}</div>
          <div className="soft small num">{[fmtDay(a.date), a.source === 'zwift' && 'Zwift', a.hr_avg && `Puls ${a.hr_avg}`, a.power_avg && `${a.power_avg} W`].filter(Boolean).join(', ')}</div></div>
          <div className="num" style={{ textAlign: 'right' }}>{fmtDuration(a.seconds)}<div className="soft small">{a.meters ? (a.sport === 'swim' ? `${fmtNum(a.meters, 0)} m` : `${fmtNum(a.meters / 1000)} km`) : ''}</div></div></li>)}</ul>
        {!list.length && <p className="soft">In diesem Zeitraum gibt es keine Einheit dieser Sportart.</p>}
        {list.length > n && <button className="btn fill" style={{ marginTop: 12 }} onClick={() => setN(n + 30)}>Mehr anzeigen</button>}</div></section>
    </>
  );
}
