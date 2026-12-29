import { AnimatePresence, motion, useScroll, useTransform } from 'motion/react';
import { useRef, useState } from 'react';
import { addDays, fmtDay, monday, WD_LONG, weekday } from '../../shared/dates.ts';
import { fmtDuration, fmtNum } from '../../shared/metrics.ts';
import { PHASE_NAME, SPORTS, SPORT_NAME, type PlanWeek } from '../../shared/types.ts';
import { I } from '../ui/icons.tsx';
import { color, Field, SessionRow, Sheet, useData } from '../ui/kit.tsx';
import { SeasonWave } from '../ui/SeasonWave.tsx';

const kind = (w: PlanWeek) => (w.cycle === 4 ? (w.phase === 'uebergang' ? 'Regeneration nach dem Rennen' : 'Erholungswoche') : w.cycle ? `Belastungswoche ${w.cycle} von 3` : PHASE_NAME[w.phase]);

function Zoom({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLLIElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] });
  const scale = useTransform(scrollYProgress, [0, 0.28, 0.75, 1], [0.86, 1, 1, 0.92]);
  return <motion.li ref={ref} style={{ scale }}>{children}</motion.li>;
}

export function Plan() {
  const { data, today, send, openSession } = useData();
  const cur = monday(today); const [open, setOpen] = useState(cur); const [block, setBlock] = useState(false);
  const weeks = data.weeks.filter((w) => w.start >= cur);
  const list = useRef<HTMLUListElement>(null);
  const pick = (s: string) => { if (s < cur) return; setOpen(s); setTimeout(() => list.current?.querySelector(`[data-w="${s}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60); };
  return (
    <>
      <div className="page-head"><h1>Dein Plan</h1><button className="btn line" onClick={() => setBlock(true)}>Keine Zeit</button></div>
      <p className="soft">Drei Wochen steigern, eine Woche erholen. Tippe auf eine Woche in der Welle.</p>
      <SeasonWave weeks={data.weeks} races={data.races} today={today} active={open} onPick={pick} />
      <ul className="stack" ref={list} style={{ marginTop: 10 }}>
        {weeks.map((w) => {
          const end = addDays(w.start, 6); const ses = data.sessions.filter((s) => s.date >= w.start && s.date <= end); const is = open === w.start;
          const sum = (sp: string) => ses.filter((s) => s.sport === sp && s.slot !== 'race').reduce((t, s) => t + s.minutes, 0);
          const days = Array.from({ length: 7 }, (_, i) => addDays(w.start, i));
          return <Zoom key={w.start}><div data-w={w.start}>
            <button className={`week ${w.cycle === 4 ? 'rest' : ''} ${w.start === cur ? 'now' : ''}`} aria-expanded={is} onClick={() => setOpen(is ? '' : w.start)}>
              <span style={{ fontWeight: 600 }}>{w.start === cur ? 'Diese Woche' : `${fmtDay(w.start)} bis ${fmtDay(end)}`}</span><span className="num" style={{ fontWeight: 600 }}>{fmtNum(ses.filter((s) => s.slot !== 'race').reduce((t, s) => t + s.minutes, 0) / 60)} h</span>
              <span className="soft small">{kind(w)}{w.cycle ? `, ${PHASE_NAME[w.phase]}` : ''}</span><motion.span animate={{ rotate: is ? 180 : 0 }} className="soft" style={{ justifySelf: 'end', display: 'grid' }}><I n="down" size={20} /></motion.span>
              <span className="mix" role="img" aria-label={SPORTS.map((s) => `${SPORT_NAME[s]} ${fmtDuration(sum(s) * 60)}`).join(', ')}>{SPORTS.map((s) => (sum(s) ? <i key={s} style={{ ...color(s), flex: sum(s) }} /> : null))}</span>
            </button>
            <AnimatePresence initial={false}>{is && <motion.div key="d" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.32, ease: [0.3, 0.9, 0.3, 1] }} style={{ overflow: 'hidden' }}>
              <div className="stack" style={{ padding: '18px 0 14px' }}>{days.map((d) => { const l = ses.filter((s) => s.date === d); const b = data.blocks.filter((x) => x.date === d); if (d < today && !l.length) return null;
                return <div key={d} className="stack" style={{ gap: 8 }}><div className="between small"><span style={{ fontWeight: 600 }}>{WD_LONG[weekday(d)]}</span><span className="soft">{fmtDay(d)}</span></div>
                  {b.map((x) => <div key={x.id} className="between small soft"><span>{x.label}</span>{x.source === 'manuell' && <button style={{ textDecoration: 'underline', minHeight: 32 }} onClick={() => send('DELETE', `/blocks/${x.id}`, {}, 'Tag wieder frei. Der Plan ist angepasst.')}>Aufheben</button>}</div>)}
                  {l.map((s) => <SessionRow key={s.key} s={s} onOpen={() => openSession(s)} />)}{!l.length && !b.length && <p className="soft small">Frei</p>}</div>; })}</div>
            </motion.div>}</AnimatePresence></div></Zoom>;
        })}
      </ul>
      <Sheet open={block} title="Keine Zeit zum Trainieren" sub="Der Plan verlegt die Einheiten auf andere Tage, soweit es passt." onClose={() => setBlock(false)}><BlockForm onClose={() => setBlock(false)} /></Sheet>
    </>
  );
}
function BlockForm({ onClose }: { onClose: () => void }) {
  const { today, send } = useData(); const [from, setFrom] = useState(today); const [to, setTo] = useState(today); const [label, setLabel] = useState('');
  return <form onSubmit={async (e) => { e.preventDefault(); if (await send('POST', '/blocks', { from, to: to < from ? from : to, label }, 'Eingetragen. Der Plan ist angepasst.')) onClose(); }}>
    <div className="pair"><Field label="Von"><input type="date" required min={today} value={from} onChange={(e) => { setFrom(e.target.value); if (to < e.target.value) setTo(e.target.value); }} /></Field><Field label="Bis"><input type="date" required min={from} value={to} onChange={(e) => setTo(e.target.value)} /></Field></div>
    <Field label="Grund"><input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={80} placeholder="Optional, zum Beispiel Dienstreise" /></Field>
    <button className="btn main fill">Tage sperren</button></form>;
}
