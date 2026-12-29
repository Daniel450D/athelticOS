import { motion, useReducedMotion, useScroll, useTransform } from 'motion/react';
import { useRef, useState } from 'react';
import { addDays, diffDays, fmtDay, fmtLong, monday, WD_SHORT } from '../../shared/dates.ts';
import { fuelFor } from '../../shared/fuel.ts';
import { fmtDuration } from '../../shared/metrics.ts';
import { CYCLE_FACTOR } from '../../shared/planner.ts';
import { PHASE_NAME } from '../../shared/types.ts';
import { FuelView } from '../ui/Fuel.tsx';
import { I } from '../ui/icons.tsx';
import { color, SessionRow, useData } from '../ui/kit.tsx';
import { Water } from '../ui/Water.tsx';

export function Today() {
  const { data, today, go, leave, openSession, openSettings } = useData();
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress: p } = useScroll({ target: ref, offset: ['start start', 'end end'] });
  const plan = useRef<HTMLElement>(null);
  // Bei reduzierter Bewegung ist die Bühne nur einen Bildschirm hoch und bleibt stehen.
  const still = useReducedMotion();
  // Beim Scrollen taucht man durch die Zahl hindurch ins Wasser.
  const scale = useTransform(p, [0, 0.75], [1, 5.5]); const fade = useTransform(p, [0.25, 0.6], [1, 0]);
  const zoom = useTransform(p, [0, 1], [1, 1.9]); const foot = useTransform(p, [0, 0.25], [1, 0]);
  const in2 = useTransform(p, [0.5, 0.78], [0, 1]); const scale2 = useTransform(p, [0.5, 0.9], [0.6, 1]);

  const week = data.weeks.find((w) => w.start === monday(today)); const cyc = week?.cycle ?? 0;
  const next = data.races.filter((r) => r.date >= today); const race = next.find((r) => r.priority === 'A') ?? next[0];
  const days = race ? diffDays(today, race.date) : null;
  const max = Math.max(...data.weeks.map((w) => w.hours), 1);
  const [day, setDay] = useState(today);
  const of = (d: string) => data.sessions.filter((s) => s.date === d);
  const list = of(day); const main = [...list].sort((a, b) => b.minutes * b.intensity - a.minutes * a.intensity)[0];
  const kg = data.weights.at(-1)?.kg ?? null; const block = data.blocks.find((b) => b.date === day);
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(monday(today), i));
  const weekMin = weekDays.flatMap(of).filter((s) => s.slot !== 'race').reduce((t, s) => t + s.minutes, 0);
  const sentence = !week ? '' : cyc === 4 && week.phase !== 'uebergang' ? 'Erholungswoche. Weniger Umfang, damit dein Körper die letzten drei Wochen verarbeitet.'
    : cyc ? `Belastungswoche ${cyc} von 3.${cyc < 3 ? ' Nächste Woche kommt noch etwas dazu.' : ' Danach folgt die Erholung.'}` : 'Weniger Umfang, volle Frische für dein Rennen.';

  return (
    <>
      <div className="hero" ref={ref}>
        <div className="stage">
          <motion.div className="water" style={still ? undefined : { scale: zoom }}><Water energy={week ? week.hours / max : 0.5} /></motion.div>
          <div className="top"><button className="who" onClick={leave} aria-label={`${data.profile.name}, Profil wechseln`}><I n="swap" size={20} />{data.profile.name}</button><button className="icon-btn" onClick={openSettings} aria-label="Einstellungen"><I n="gear" /></button></div>
          <motion.div className="count" style={still ? undefined : { scale, opacity: fade }}>
            {race && days !== null ? (days === 0 ? <><h1 className="count-t lead" style={{ fontSize: 'clamp(3rem,16vw,6rem)' }}>Renntag</h1><p style={{ margin: '10px auto 0' }}>{race.name}</p></>
              : <><h1 className="big num">{days}</h1><p style={{ marginTop: 14 }}>{days === 1 ? 'Tag' : 'Tage'} bis {race.name}</p>{of(today).length > 0 && <button className="btn next" onClick={() => plan.current?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })}><span>Heute: {of(today)[0].title}</span><I n="down" size={18} /></button>}</>)
              : <><h1 className="lead">{week ? PHASE_NAME[week.phase] : 'Los geht’s'}</h1><button className="btn main" style={{ marginTop: 22 }} onClick={() => go('ziele')}>Wettkampf eintragen</button></>}
          </motion.div>
          <motion.div className="foot" style={still ? undefined : { opacity: foot }}>
            {cyc > 0 && <div className="rhythm" role="img" aria-label={`Woche ${cyc} im 3+1-Rhythmus`}>{([1, 2, 3, 4] as const).map((c, i) => <motion.i key={c} className={c === cyc ? 'now' : ''} style={{ height: `${((CYCLE_FACTOR[c] - 0.35) / 0.81) * 100}%` }} initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ delay: 0.15 + i * 0.09 }} />)}</div>}
            <div className="between small" style={{ marginTop: 10 }}><span>{week ? PHASE_NAME[week.phase] : ''}</span><span>{cyc ? (cyc === 4 ? 'Erholungswoche' : `Belastungswoche ${cyc} von 3`) : ''}</span></div>
          </motion.div>
          <motion.div className="second" style={{ opacity: in2, scale: scale2 }} aria-hidden="true"><h2 style={{ fontSize: '2rem' }}>{fmtLong(today)}</h2><p>{of(today).length ? `${fmtDuration(of(today).filter((s) => s.slot !== 'race').reduce((t, s) => t + s.minutes, 0) * 60)} Training` : 'Heute ist frei'}</p></motion.div>
        </div>
      </div>

      <section ref={plan} className="section" style={{ paddingTop: 0, scrollMarginTop: 24 }}>
        <div className="days" role="group" aria-label="Tage dieser Woche">
          {weekDays.map((d, i) => <button key={d} aria-pressed={d === day} aria-label={fmtLong(d)} onClick={() => setDay(d)} className="num"><span className="d">{WD_SHORT[i]}</span><span className={d === today ? 'today' : ''}>{+d.slice(8)}</span><span className="dots">{of(d).slice(0, 3).map((s) => <i key={s.id} style={{ ...color(s.sport), opacity: s.status === 'planned' ? 1 : 0.4 }} />)}</span></button>)}
        </div>
      </section>
      <section className="section" style={{ paddingTop: 26 }}>
        <header><h2>{day === today ? 'Heute' : fmtLong(day)}</h2></header>
        <div className="stack">
          {block && <p className="soft">Kein Training eingeplant: {block.label}</p>}
          {list.map((s) => <SessionRow key={s.key} s={s} onOpen={() => openSession(s)} />)}
          {!list.length && !block && <p className="soft">{day < today && !data.sessions.some((s) => s.date < today) ? 'Dein Plan beginnt heute.' : 'Kein Training geplant. Genieß den freien Tag.'}</p>}
        </div>
      </section>
      {main && <section className="section"><header><h2>Essen rund um {main.slot === 'race' ? 'das Rennen' : main.title.includes('Schwimmen') ? 'das Schwimmen' : 'dein Training'}</h2></header><FuelView fuel={fuelFor(main, kg)} /></section>}
      {week && <section className="section"><header><h2>Diese Woche</h2><span className="soft num">{fmtDuration(weekMin * 60)}</span></header><p>{sentence}</p>
        {race && race.id !== next[0].id && <p className="soft" style={{ marginTop: 8 }}>Davor: {next[0].name} am {fmtDay(next[0].date)}.</p>}</section>}
      {!data.connection && !data.activities.length && <section className="section"><div className="panel stack"><h3>Deine bisherigen Trainings fehlen noch</h3><p className="soft">Verbinde Garmin oder importiere Dateien. Dann passt sich dein Startumfang an und die Analyse füllt sich.</p><button className="btn" onClick={openSettings}>Daten verbinden</button></div></section>}
      {data.connection?.status === 'error' && <section className="section"><div className="panel stack"><h3>Garmin-Abgleich gestört</h3><p className="soft">{data.connection.message}</p><button className="btn" onClick={openSettings}>Einstellungen öffnen</button></div></section>}
    </>
  );
}
