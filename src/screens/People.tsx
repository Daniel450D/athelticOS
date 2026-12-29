import { motion } from 'motion/react';
import { useCallback, useEffect, useState } from 'react';
import { diffDays, fmtDay, fmtLong, todayIn } from '../../shared/dates.ts';
import { fmtNum } from '../../shared/metrics.ts';
import type { ProfileData, ProfileSummary } from '../../shared/types.ts';
import { api, ApiError, call } from '../lib/api.ts';
import { ProfileForm } from './ProfileForm.tsx';
import { Sheet } from '../ui/kit.tsx';
import { Count, Headline } from '../ui/glass.tsx';
import { I } from '../ui/icons.tsx';
import { Face, PhotoEditor } from '../ui/Photo.tsx';

export function People({ onOpen, onAuthLost }: { onOpen: (id: string) => void; onAuthLost: () => void }) {
  const [list, setList] = useState<ProfileSummary[] | null>(null); const [err, setErr] = useState(''); const [add, setAdd] = useState(false); const [shot, setShot] = useState<ProfileSummary['profile'] | null>(null);
  const load = useCallback(() => { api.profiles().then((l) => { setList(l); setErr(''); }).catch((e) => (e instanceof ApiError && e.status === 401 ? onAuthLost() : setErr(e.message))); }, [onAuthLost]);
  useEffect(load, [load]);
  const today = todayIn();
  return (
    <main className="people">
      <Headline over={fmtLong(today)} a={list?.length === 0 ? 'Wer trainiert hier?' : 'Wer trainiert heute?'} b={list?.length ? 'Wähle dein Profil.' : undefined} />
      {err && <div className="stack"><p className="err" role="alert">{err}</p><button className="btn" onClick={load}>Noch einmal versuchen</button></div>}
      {list?.length === 0 && <p className="soft">Lege für jedes Familienmitglied ein Profil an. Ihr seht gegenseitig eure Pläne und Fortschritte.</p>}
      {!!list?.length && <ul>
        {list.map((p, i) => {
          const h = p.week_seconds / 3600; const goal = p.week_planned_minutes / 60;
          return <motion.li key={p.profile.id} initial={{ y: 40, scale: 0.94 }} animate={{ y: 0, scale: 1 }} transition={{ delay: i * 0.07 }}>
            <motion.button className="person" whileTap={{ scale: 0.97 }} onClick={() => onOpen(p.profile.id)}>
              <span className="id"><Face p={p.profile} /><span><span className="name wide">{p.profile.name}</span>
                <span className="soft">{p.today.length ? `Heute: ${p.today.map((s) => s.title).join(', ')}` : 'Heute frei'}</span></span></span>
                <span className="bar"><motion.i initial={{ scaleX: 0 }} animate={{ scaleX: goal ? Math.min(1, h / goal) : 0 }} transition={{ delay: 0.3 + i * 0.1, duration: 0.8 }} /></span>
                <dl className="facts num">
                  <div><dt>Diese Woche</dt><dd><Count v={h} digits={1} /> von {fmtNum(goal, 0)} h</dd></div>
                  <div><dt>Gewicht</dt><dd>{p.weight ? `${fmtNum(p.weight.kg)} kg` : 'Offen'}</dd></div>
                  <div><dt>{p.next_race ? fmtDay(p.next_race.date) : 'Wettkampf'}</dt><dd>{p.next_race ? (diffDays(today, p.next_race.date) === 0 ? 'Heute' : `in ${diffDays(today, p.next_race.date)} T.`) : 'Offen'}</dd></div>
                </dl>
            </motion.button>
            {!p.profile.photo && <button className="add-photo" onClick={() => setShot(p.profile)} aria-label={`Foto für ${p.profile.name} hinzufügen`}><span><I n="camera" size={17} /></span></button>}</motion.li>;
        })}</ul>}
      {list && <button className={`btn ${list.length ? 'line' : 'main'}`} style={{ alignSelf: 'center' }} onClick={() => setAdd(true)}>{list.length ? 'Weiteres Profil anlegen' : 'Erstes Profil anlegen'}</button>}
      <Sheet open={add} title="Neues Profil" onClose={() => setAdd(false)}>
        <ProfileForm onSave={async (b) => { await call<ProfileData>('POST', 'profiles', b); setAdd(false); load(); }} label="Profil anlegen" />
      </Sheet>
      <Sheet open={!!shot} title="Profilfoto" sub={shot?.name} onClose={() => setShot(null)}>{shot && <PhotoEditor profile={shot} onSaved={() => { setShot(null); load(); }} />}</Sheet>
    </main>
  );
}
