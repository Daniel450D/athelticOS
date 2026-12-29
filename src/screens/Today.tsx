import { motion } from 'motion/react';
import { Face } from '../ui/Photo.tsx';
import { useMemo, useState } from 'react';
import { addDays, diffDays, fmtDay, fmtLong, monday, WD_SHORT } from '../../shared/dates.ts';
import { fuelFor } from '../../shared/fuel.ts';
import { fmtDuration, fmtNum, formCurve, formScore, formText, weeklyVolume } from '../../shared/metrics.ts';
import { PHASE_NAME, SPORT_NAME } from '../../shared/types.ts';
import { FuelView } from '../ui/Fuel.tsx';
import { ShoppingCard } from './Shopping.tsx';
import { Big, Card, Count, Headline, Ring } from '../ui/glass.tsx';
import { I } from '../ui/icons.tsx';
import { color, Duty, FeelPick, SessionRow, useData } from '../ui/kit.tsx';

export function Today() {
  const { data, today, go, leave, openSession, openSettings } = useData();
  const week = data.weeks.find((w) => w.start === monday(today)); const cyc = week?.cycle ?? 0;
  const next = data.races.filter((r) => r.date >= today); const race = next.find((r) => r.priority === 'A') ?? next[0];
  const left = race ? diffDays(today, race.date) : null;
  const [day, setDay] = useState(today);
  const of = (d: string) => data.sessions.filter((s) => s.date === d);
  const list = of(day); const main = [...list].sort((a, b) => b.minutes * b.intensity - a.minutes * a.intensity)[0];
  const now = of(today); const lead = [...now].sort((a, b) => b.minutes * b.intensity - a.minutes * a.intensity)[0];
  const kg = data.weights.at(-1)?.kg ?? null; const block = data.blocks.find((b) => b.date === day);
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(monday(today), i));
  const goal = weekDays.flatMap(of).filter((s) => s.slot !== 'race').reduce((t, s) => t + s.minutes, 0) / 60;
  const curve = useMemo(() => formCurve(data.activities, data.profile, today, 14), [data.activities, data.profile, today]);
  const vol = useMemo(() => weeklyVolume(data.activities, today, 12), [data.activities, today]);
  const form = curve.at(-1); const base = curve.at(-2); const score = form && form.fitness > 3 ? formScore(form) : null;
  const top = Math.max(...vol.map((v) => v.total), 0.1); const done = vol.at(-1)!.total; const last = data.activities[0];
  const cycle = !week ? '' : cyc === 4 ? 'Erholungswoche' : cyc ? `Belastungswoche ${cyc} von 3` : PHASE_NAME[week.phase];
  const start = data.profile.cycle_start; const soon = today < start;
  // Nach dem Abgleich fehlt oft noch das Gefühl zur letzten Einheit.
  const ask = data.sessions.filter((s) => s.status === 'done' && !s.feel && s.slot !== 'race' && s.date <= today && s.date >= addDays(today, -2)).at(-1);
  const plan = soon ? `Dein Plan startet am ${fmtLong(start)}.` : lead ? (lead.slot === 'race' ? 'Alles Gute für dein Rennen.' : now.every((s) => s.status === 'done') ? 'Für heute ist alles erledigt.' : `Heute: ${lead.title}.`) : 'Heute ist frei.';

  return (
    <>
      <div className="bar-top"><button className="who" onClick={leave} aria-label={`${data.profile.name}, Profil wechseln`}>{data.profile.photo ? <Face p={data.profile} className="small" /> : <I n="swap" size={20} />}{data.profile.name}</button><button className="icon-btn" onClick={openSettings} aria-label="Einstellungen"><I n="gear" /></button></div>
      <Headline tall over={fmtLong(today)} a={race ? (left === 0 ? `Heute ist ${race.name}.` : `${left} ${left === 1 ? 'Tag' : 'Tage'} bis ${race.name}.`) : soon ? 'Bald geht es los.' : `${week ? PHASE_NAME[week.phase] : 'Training'} läuft.`} b={plan}
        facts={[cycle, goal > 0 && `${fmtNum(goal)} h geplant`]} />
      <div className="grid">
        {ask && <Card wide title={`Wie war „${ask.title}“?`} pill={ask.date === today ? 'Heute' : fmtDay(ask.date)}><FeelPick s={ask} /></Card>}
        {data.adaptation.notes.length > 0 && <Card wide title="Dein Plan passt sich an" pill={data.adaptation.factor !== 1 && week && cyc > 0 && cyc < 4 ? `${data.adaptation.factor > 1 ? '+' : '−'}${Math.abs(Math.round((data.adaptation.factor - 1) * 100))} % Umfang` : undefined}>{data.adaptation.notes.map((n) => <p key={n}>{n}</p>)}</Card>}
        <Card wide title={day === today ? 'Heute' : fmtLong(day)} pill={list.length ? fmtDuration(list.filter((s) => s.slot !== 'race').reduce((t, s) => t + s.minutes, 0) * 60) : undefined}>
          <div className="days" role="group" aria-label="Tage dieser Woche">
            {weekDays.map((d, i) => <button key={d} aria-pressed={d === day} aria-label={fmtLong(d)} onClick={() => setDay(d)} className="num"><span className="d">{WD_SHORT[i]}</span><span className={d === today ? 'today' : ''}>{+d.slice(8)}</span><span className="dots">{of(d).slice(0, 3).map((s) => <i key={s.id} style={{ ...color(s.sport), opacity: s.status === 'planned' ? 1 : 0.4 }} />)}</span></button>)}
          </div>
          <Duty date={day} />
          {block && <p className="soft">Kein Training eingeplant: {block.label}</p>}
          {list.map((s) => <SessionRow key={s.key} s={s} onOpen={() => openSession(s)} />)}
          {!list.length && !block && <p className="soft">{day < start ? `Dein Plan startet am ${fmtLong(start)}.` : day < today && !data.sessions.some((s) => s.date < today) ? 'Dein Plan hat heute begonnen.' : 'Kein Training geplant. Genieß den freien Tag.'}</p>}
        </Card>
        <ShoppingCard />
        {main && <Card wide title={main.slot === 'race' ? 'Essen rund um das Rennen' : `Essen rund um: ${main.title}`}><FuelView fuel={fuelFor(main, kg)} date={day} /></Card>}
        {score !== null && form && base && <Card title="Form" pill={formText(score)[0].replace('.', '')} foot="Berechnet aus deinen Trainings, ohne Schlaf und HRV.">
          <div className="ringrow"><Ring value={score} label="Form" /><ul className="kv num"><li><span className="soft">Fitness</span><b>{fmtNum(base.fitness, 0)}</b></li><li><span className="soft">Ermüdung</span><b>{fmtNum(base.fatigue, 0)}</b></li><li><span className="soft">Bilanz</span><b>{form.form >= 0.5 ? '+' : form.form <= -0.5 ? '−' : ''}{fmtNum(Math.abs(form.form), 0)}</b></li></ul></div>
          <p>{formText(score)[1]}</p></Card>}
        <Card title="Diese Woche" pill={cycle} foot={data.activities.length ? 'Trainingsstunden der letzten zwölf Wochen' : 'Füllt sich mit deinen Trainings.'}>
          <Big unit={`von ${fmtNum(goal)} h`}><Count v={done} digits={1} /></Big>
          {data.activities.length > 0 && <div className="wk" role="img" aria-label={`Stunden pro Woche: ${vol.map((v) => fmtNum(v.total)).join(', ')}`}>{vol.map((v, i) => <motion.i key={v.start} style={{ height: `${(v.total / top) * 100}%` }} initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ delay: 0.45 + i * 0.045, duration: 0.5, ease: [0.2, 0.8, 0.2, 1] }} />)}</div>}
        </Card>
        {race && left !== null ? <Card title={race.name} pill="Ziele" onClick={() => go('ziele')} foot={next[0].id !== race.id ? `Davor: ${next[0].name} am ${fmtDay(next[0].date)}` : fmtLong(race.date)}><Big unit={left === 1 ? 'Tag' : 'Tage'}><Count v={left} /></Big></Card>
          : <Card title="Wettkampf"><p className="soft">Mit einem Ziel baut sich der Plan genau auf diesen Tag auf.</p><button className="btn main" onClick={() => go('ziele')}>Wettkampf eintragen</button></Card>}
        {last && <Card title="Letztes Training" pill={last.source === 'zwift' ? 'Zwift' : SPORT_NAME[last.sport]} foot={[fmtDay(last.date), fmtDuration(last.seconds), last.hr_avg && `Puls ${last.hr_avg}`].filter(Boolean).join(', ')}>
          {last.meters ? <Big unit={last.sport === 'swim' ? 'm' : 'km'}><Count v={last.sport === 'swim' ? last.meters : last.meters / 1000} digits={last.sport === 'swim' ? 0 : 1} /></Big> : <Big unit="min"><Count v={last.seconds / 60} /></Big>}<p className="soft ellipsis">{last.name}</p></Card>}
        {!data.connection && !data.activities.length && <Card title="Garmin und Zwift" pill="Noch offen"><p className="soft">Verbinde Garmin oder importiere Dateien. Dann passt sich dein Startumfang an und die Analyse füllt sich.</p><button className="btn main" onClick={openSettings}>Daten verbinden</button></Card>}
        {data.connection?.status === 'error' && <Card title="Garmin-Abgleich gestört"><p className="soft">{data.connection.message}</p><button className="btn" onClick={openSettings}>Einstellungen öffnen</button></Card>}
      </div>
    </>
  );
}
