import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { todayIn } from '../shared/dates.ts';
import type { ProfileData, Session } from '../shared/types.ts';
import { api, ApiError, call } from './lib/api.ts';
import { busyDays } from './lib/calendar.ts';
import { Icon, I } from './ui/icons.tsx';
import { Backdrop } from './ui/Backdrop.tsx';
import { DataCtx } from './ui/kit.tsx';
import { Gate } from './screens/Gate.tsx';
import { People } from './screens/People.tsx';
import { Today } from './screens/Today.tsx';
import { Plan } from './screens/Plan.tsx';
import { Analyse } from './screens/Analyse.tsx';
import { Stride } from './screens/Stride.tsx';
import { Body } from './screens/Body.tsx';
import { Races } from './screens/Races.tsx';
import { SessionSheet } from './screens/SessionSheet.tsx';
import { Settings } from './screens/Settings.tsx';

const TABS: [string, string, keyof typeof Icon][] = [['heute', 'Heute', 'today'], ['plan', 'Plan', 'plan'], ['analyse', 'Analyse', 'chart'], ['koerper', 'Körper', 'body'], ['ziele', 'Ziele', 'goal']];
const SCREENS: Record<string, () => React.ReactNode> = { heute: Today, plan: Plan, analyse: Analyse, laufstil: Stride, koerper: Body, ziele: Races };
const parse = () => { const [, id = '', tab = 'heute'] = location.hash.split('/'); return { id, tab: SCREENS[tab] ? tab : 'heute' }; };

export function App() {
  const [phase, setPhase] = useState<'load' | 'setup' | 'login' | 'in' | 'error'>('load');
  const [route, setRoute] = useState(parse);
  const [online, setOnline] = useState(navigator.onLine);

  const boot = useCallback(() => {
    setPhase('load');
    api.state().then((s) => setPhase(!s.configured ? 'setup' : s.authed ? 'in' : 'login')).catch(() => setPhase('error'));
  }, []);
  useEffect(() => {
    boot();
    const h = () => setRoute(parse()); const n = () => setOnline(navigator.onLine);
    addEventListener('hashchange', h); addEventListener('online', n); addEventListener('offline', n);
    return () => { removeEventListener('hashchange', h); removeEventListener('online', n); removeEventListener('offline', n); };
  }, [boot]);
  const out = useCallback(() => { location.hash = ''; navigator.serviceWorker?.controller?.postMessage('clear'); setPhase('login'); }, []);

  const screen = phase === 'in' && route.id ? route.tab : 'start';
  return <><Backdrop view={screen} />{view()}</>;

  function view() {
  if (phase === 'load') return <main className="gate" aria-busy="true"><p className="soft" style={{ textAlign: 'center' }}>Einen Moment …</p></main>;
  if (phase === 'error') return <main className="gate"><h1>Keine Verbindung</h1><p className="soft">Die App erreicht den Server gerade nicht.</p><button className="btn main" onClick={boot}>Noch einmal versuchen</button></main>;
  if (phase !== 'in') return <Gate setup={phase === 'setup'} onDone={boot} />;
  return (
    <>
      {!online && <div className="offline" role="status">Offline. Du siehst den letzten geladenen Stand.</div>}
      <AnimatePresence mode="popLayout" initial={false}>
        {route.id
          ? <motion.div key={route.id} initial={{ opacity: 0, scale: 0.86 }} animate={{ opacity: 1, scale: 1, transitionEnd: { transform: 'none' } }} exit={{ opacity: 0, scale: 0.92 }} style={{ transformOrigin: '50% 40vh' }}><Profile id={route.id} tab={route.tab} onAuthLost={out} /></motion.div>
          : <motion.div key="people" initial={{ opacity: 0, scale: 1.12 }} animate={{ opacity: 1, scale: 1, transitionEnd: { transform: 'none' } }} exit={{ opacity: 0, scale: 1.3 }} style={{ transformOrigin: '50% 40vh' }}><People onOpen={(id) => { location.hash = `/${id}/heute`; }} onAuthLost={out} /></motion.div>}
      </AnimatePresence>
    </>
  );
  }
}

function Profile({ id, tab, onAuthLost }: { id: string; tab: string; onAuthLost: () => void }) {
  const [data, setData] = useState<ProfileData | null>(null);
  const [fail, setFail] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [open, setOpen] = useState<Session | null>(null);
  const [settings, setSettings] = useState(false);
  const [today, setToday] = useState(todayIn());
  const timer = useRef(0);
  const toast = useCallback((m: string) => { setNote(m); clearTimeout(timer.current); timer.current = window.setTimeout(() => setNote(null), 4500); }, []);
  const leave = useCallback(() => { location.hash = ''; scrollTo(0, 0); }, []);

  const refresh = useCallback(async (background = false) => {
    try {
      const d = await api.profile(id); setData(d); setFail(null); setToday(todayIn());
      // Kalender höchstens alle sechs Stunden neu lesen
      if (d.profile.calendar_url && navigator.onLine && (!d.calendar_synced || Date.now() - Date.parse(d.calendar_synced) > 6 * 3600_000)) {
        try { setData(await call<ProfileData>('PUT', `profiles/${id}/calendar`, { days: await busyDays(await api.calendar(id), todayIn()) })); }
        catch (e) { if (!background) toast(e instanceof ApiError ? e.message : 'Der Kalender konnte nicht gelesen werden.'); }
      }
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) onAuthLost();
      else if (e instanceof ApiError && e.status === 404) leave();
      else if (!background) setFail((e as Error).message);
    }
  }, [id, leave, onAuthLost, toast]);
  useEffect(() => {
    refresh();
    const v = () => { if (!document.hidden) refresh(true); };
    document.addEventListener('visibilitychange', v); return () => document.removeEventListener('visibilitychange', v);
  }, [refresh]);
  // Beim Wechsel blenden die Karten erst aus, kurz ist nur das Bild zu sehen.
  const [shown, setShown] = useState(tab);
  useEffect(() => { if (shown === tab) return; const t = window.setTimeout(() => setShown(tab), matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 200); return () => clearTimeout(t); }, [tab, shown]);
  useEffect(() => { scrollTo(0, 0); }, [shown, !data]);

  const send = useCallback(async (method: string, path: string, body?: unknown, done?: string) => {
    try { setData(await call<ProfileData>(method, `profiles/${id}${path}`, body)); if (done) toast(done); return true; }
    catch (e) { if (e instanceof ApiError && e.status === 401) onAuthLost(); toast((e as Error).message); return false; }
  }, [id, onAuthLost, toast]);

  if (fail) return <main className="gate"><h1>Das hat nicht geklappt</h1><p className="soft">{fail}</p><button className="btn main" onClick={() => refresh()}>Noch einmal versuchen</button><button className="btn line" onClick={leave}>Zur Auswahl</button></main>;
  if (!data) return <main className="gate" aria-busy="true"><p className="soft" style={{ textAlign: 'center' }}>Dein Plan wird geladen …</p></main>;
  const Screen = SCREENS[shown]; const dock = tab === 'laufstil' ? 'analyse' : tab; const go = (t: string) => { location.hash = `/${id}/${t}`; };
  return (
    <DataCtx.Provider value={{ data, today, send, setData, toast, go, leave, openSession: setOpen, openSettings: () => setSettings(true) }}>
      <main className={shown === tab ? 'shell' : 'shell leaving'} key={shown}><Screen /></main>
      <nav className="tabs" aria-label="Bereiche">
        {TABS.map(([t, l, i]) => <button key={t} aria-current={t === dock ? 'page' : undefined} onClick={() => (t === tab ? scrollTo({ top: 0, behavior: 'smooth' }) : go(t))}>{t === dock && <motion.span layoutId="pill" className="pill" />}<I n={i} size={21} />{t === dock ? l : <span className="sr">{l}</span>}</button>)}
      </nav>
      <SessionSheet session={open} onClose={() => setOpen(null)} />
      <Settings open={settings} onClose={() => setSettings(false)} onLogout={async () => { try { await call('POST', 'logout'); onAuthLost(); } catch (e) { toast((e as Error).message); } }} />
      <AnimatePresence>{note && <motion.div className="toast" role="status" initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 20, opacity: 0 }}>{note}</motion.div>}</AnimatePresence>
    </DataCtx.Provider>
  );
}
