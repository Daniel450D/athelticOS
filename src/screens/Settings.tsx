import { useState } from 'react';
import { todayIn } from '../../shared/dates.ts';
import type { ActivityInput, ProfileData } from '../../shared/types.ts';
import { api, call } from '../lib/api.ts';
import { busyDays } from '../lib/calendar.ts';
import { readFile } from '../lib/importers.ts';
import { Field, Sheet, useData } from '../ui/kit.tsx';
import { ProfileForm } from './ProfileForm.tsx';

const stamp = (iso: string) => new Date(iso).toLocaleString('de-DE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
type View = 'menu' | 'profile' | 'garmin' | 'files' | 'calendar' | 'family';

export function Settings({ open, onClose, onLogout }: { open: boolean; onClose: () => void; onLogout: () => void }) {
  const [view, setView] = useState<View>('menu'); const { data } = useData(); const c = data.connection;
  const close = () => { onClose(); setTimeout(() => setView('menu'), 300); };
  const title: Record<View, string> = { menu: 'Einstellungen', profile: 'Profil', garmin: 'Garmin Connect', files: 'Zwift und Dateien', calendar: 'Kalender', family: 'Familie und Daten' };
  const items: [View, string, string][] = [
    ['profile', 'Profil', `${data.profile.name}, höchstens ${String(data.profile.hours_max).replace('.', ',')} h pro Woche`],
    ['garmin', 'Garmin Connect', c ? (c.status === 'error' ? c.message ?? 'Gestört' : `Verbunden, zuletzt ${c.last_sync ? stamp(c.last_sync) : 'nie'}`) : 'Nicht verbunden'],
    ['files', 'Zwift und Dateien', 'Fahrten über Garmin oder als Datei'],
    ['calendar', 'Kalender', data.profile.calendar_url ? (data.calendar_synced ? `Verbunden, zuletzt ${stamp(data.calendar_synced)}` : 'Verbunden') : 'Nicht verbunden'],
    ['family', 'Familie und Daten', 'Passwort, Sicherung, Abmelden']];
  return <Sheet open={open} title={title[view]} onClose={close}>
    {view !== 'menu' && <button className="soft" style={{ justifySelf: 'start', minHeight: 36 }} onClick={() => setView('menu')}>Zurück zur Übersicht</button>}
    {view === 'menu' && <ul className="list">{items.map(([v, t, s]) => <li key={v}><button style={{ width: '100%', minHeight: 48 }} onClick={() => setView(v)}><span style={{ fontWeight: 600, display: 'block' }}>{t}</span><span className="soft small">{s}</span></button></li>)}</ul>}
    {view === 'profile' && <ProfileView onDone={() => setView('menu')} />}
    {view === 'garmin' && <Garmin />}{view === 'files' && <Files />}{view === 'calendar' && <Calendar />}{view === 'family' && <Family onLogout={onLogout} onClose={close} />}
  </Sheet>;
}

function ProfileView({ onDone }: { onDone: () => void }) {
  const { data, setData, toast, send } = useData(); const [sure, setSure] = useState(false);
  return <><ProfileForm profile={data.profile} label="Profil speichern" onSave={async (b) => { setData(await call<ProfileData>('PUT', `profiles/${data.profile.id}`, b)); toast('Gespeichert. Dein Plan ist angepasst.'); onDone(); }} />
    <div className="stack"><h3>Plan neu beginnen</h3><p className="soft">Startet diese Woche mit Belastungswoche 1 und richtet den Umfang nach deinen letzten vier Wochen. Verschobene Einheiten gehen dabei verloren.</p><button className="btn" onClick={async () => { if (!sure) return setSure(true); if (await send('POST', '/plan', {}, 'Dein Plan beginnt neu.')) onDone(); }}>{sure ? 'Wirklich neu beginnen?' : 'Plan neu beginnen'}</button></div></>;
}

function Garmin() {
  const { data, send, toast } = useData(); const c = data.connection; const [code, setCode] = useState(''); const [busy, setBusy] = useState(false); const [sure, setSure] = useState(false);
  const cmd = `uv run https://raw.githubusercontent.com/Daniel450D/athelticOS/main/tools/garmin_verbinden.py ${location.origin} ${code}`;
  return <>
    {c && <div className="stack"><p className={c.status === 'error' ? 'err' : ''}>{c.status === 'error' ? c.message : `Verbunden. Letzter Abgleich ${c.last_sync ? stamp(c.last_sync) : 'steht noch aus'}. Die App gleicht viermal am Tag von selbst ab.`}</p>
      <button className="btn main" disabled={busy} onClick={async () => { setBusy(true); await send('POST', '/garmin/sync', {}); setBusy(false); }}>{busy ? 'Garmin wird abgefragt …' : 'Jetzt abgleichen'}</button>
      <button className="btn bad" onClick={async () => { if (!sure) return setSure(true); await send('DELETE', '/garmin', {}, 'Garmin ist getrennt. Deine Trainings bleiben erhalten.'); setSure(false); }}>{sure ? 'Wirklich trennen?' : 'Verbindung trennen'}</button></div>}
    {(!c || c.status === 'error') && <div className="stack"><p className="soft">Die erste Anmeldung läuft einmal am Computer, weil Garmin keine Anmeldung aus fremden Apps anbietet. Dein Garmin-Passwort geht nur an Garmin und wird nirgends gespeichert.</p>
      {!code ? <button className="btn main" disabled={busy} onClick={async () => { setBusy(true); try { setCode((await call<{ code: string }>('POST', `profiles/${data.profile.id}/garmin/pair`)).code); } catch (e) { toast((e as Error).message); } setBusy(false); }}>Verbindung vorbereiten</button>
        : <ol className="steps"><li><b>1. Schritt</b><span>Am Computer <a href="https://docs.astral.sh/uv/getting-started/installation/" target="_blank" rel="noreferrer">uv installieren</a>, falls noch nicht vorhanden.</span></li>
          <li><b>2. Schritt</b><span>Im Terminal diesen Befehl ausführen. Er gilt eine Stunde und nur für {data.profile.name}.</span></li><li style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 10 }}><code>{cmd}</code><button className="btn" onClick={() => navigator.clipboard.writeText(cmd).then(() => toast('Befehl kopiert.'), () => toast('Kopieren ging nicht. Bitte den Text markieren.'))}>Befehl kopieren</button></li>
          <li><b>3. Schritt</b><span>Mit dem Garmin-Konto anmelden. Danach diese Seite neu öffnen.</span></li></ol>}</div>}
  </>;
}

function Files() {
  const { data, setData, toast } = useData(); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<string[]>([]);
  const pick = async (files: FileList | null) => {
    if (!files?.length) return; setBusy(true); setMsg([]);
    const all: ActivityInput[] = []; const errs: string[] = [];
    for (const f of files) { try { all.push(...await readFile(f)); } catch (e) { errs.push((e as Error).message || `${f.name} ist nicht lesbar.`); } }
    if (all.length) { try { const r = await api.importActivities(data.profile.id, all); setData(r.data); toast(`${r.added} von ${all.length} Trainings neu übernommen.`); } catch (e) { errs.push((e as Error).message); } }
    setMsg(errs); setBusy(false);
  };
  return <><div className="stack"><h3>Zwift automatisch</h3><p className="soft">Verbinde Zwift einmal mit Garmin Connect. Danach landet jede gespeicherte Fahrt bei Garmin und von dort hier, mit Zwift gekennzeichnet.</p><a className="btn" style={{ textDecoration: 'none', color: 'inherit' }} href="https://www.zwift.com/settings/connections" target="_blank" rel="noreferrer">Zwift-Verbindungen öffnen</a></div>
    <div className="stack"><h3>Dateien importieren</h3><p className="soft">FIT-Dateien aus Zwift oder Garmin und der CSV-Export „Alle Aktivitäten“ aus Garmin Connect. Doppelte Einheiten werden erkannt.</p>
      <label className="btn main" style={{ cursor: 'pointer' }}>{busy ? 'Wird gelesen …' : 'Dateien wählen'}<input type="file" multiple accept=".fit,.csv" disabled={busy} onChange={(e) => { pick(e.target.files); }} style={{ position: 'absolute', opacity: 0, width: 1, height: 1 }} /></label>{msg.map((m) => <p key={m} className="err" role="alert">{m}</p>)}</div></>;
}

function Calendar() {
  const { data, setData, toast } = useData(); const p = data.profile; const [url, setUrl] = useState(p.calendar_url ?? ''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const save = async (v: string | null) => {
    setBusy(true); setErr('');
    try {
      let d = await call<ProfileData>('PUT', `profiles/${p.id}`, { ...p, calendar_url: v }); setData(d);
      if (v) { const days = await busyDays(await api.calendar(p.id), todayIn()); d = await call<ProfileData>('PUT', `profiles/${p.id}/calendar`, { days }); setData(d); toast(`Kalender verbunden. ${days.length} volle Tage gefunden.`); } else { setUrl(''); toast('Kalender getrennt.'); }
    } catch (e) { setErr((e as Error).message || 'Der Kalender konnte nicht gelesen werden.'); }
    setBusy(false);
  };
  return <><p className="soft">Der Plan weicht Tagen aus, an denen du kaum Zeit hast: unter der Woche ab 2,5 belegten Stunden am Abend, am Wochenende ab 5 Stunden tagsüber, dazu ganztägige Termine, die als „beschäftigt“ markiert sind.</p>
    <form onSubmit={(e) => { e.preventDefault(); if (url.trim()) save(url.trim()); }}><Field label="Kalender-Link (iCal)" hint="Google: Einstellungen des Kalenders, „Privatadresse im iCal-Format“. Apple: Kalender freigeben, „Öffentlicher Kalender“."><input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://… oder webcal://…" inputMode="url" autoCapitalize="none" autoComplete="off" /></Field>
      {err && <p className="err" role="alert">{err}</p>}<button className="btn main fill" disabled={busy}>{busy ? 'Kalender wird gelesen …' : 'Kalender verbinden'}</button></form>
    {p.calendar_url && <button className="btn bad" disabled={busy} onClick={() => save(null)}>Kalender trennen</button>}</>;
}

function Family({ onLogout, onClose }: { onLogout: () => void; onClose: () => void }) {
  const { data, toast, leave } = useData(); const [old, setOld] = useState(''); const [pw, setPw] = useState(''); const [err, setErr] = useState(''); const [name, setName] = useState('');
  return <><div className="stack"><h3>Sicherung</h3><p className="soft">Alle Profile, Trainings, Gewichte und Wettkämpfe als Datei. Passwort und Garmin-Zugang sind nicht enthalten.</p><a className="btn" style={{ textDecoration: 'none', color: 'inherit' }} href="/api/export" download>Sicherung herunterladen</a></div>
    <form onSubmit={async (e) => { e.preventDefault(); setErr(''); try { await call('PUT', 'password', { old, password: pw }); setOld(''); setPw(''); toast('Passwort geändert. Andere Geräte melden sich neu an.'); } catch (x) { setErr((x as Error).message); } }}><h3>Familienpasswort ändern</h3><Field label="Bisheriges Passwort"><input type="password" required value={old} onChange={(e) => setOld(e.target.value)} autoComplete="current-password" /></Field><Field label="Neues Passwort" hint="Mindestens 10 Zeichen"><input type="password" required value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" /></Field>{err && <p className="err" role="alert">{err}</p>}<button className="btn">Passwort ändern</button></form>
    <button className="btn" onClick={onLogout}>Dieses Gerät abmelden</button>
    <form onSubmit={async (e) => { e.preventDefault(); try { await call('DELETE', `profiles/${data.profile.id}`); onClose(); leave(); } catch (x) { toast((x as Error).message); } }}><h3>Profil löschen</h3><Field label={`Zum Bestätigen „${data.profile.name}“ eingeben`} hint="Alle Daten dieses Profils werden endgültig entfernt."><input value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" /></Field><button className="btn bad" disabled={name.trim() !== data.profile.name}>Profil endgültig löschen</button></form></>;
}
