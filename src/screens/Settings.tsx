import { useState } from 'react';
import { addDays, fmtDay, fmtLong, monday, todayIn, WD_LONG, WD_SHORT } from '../../shared/dates.ts';
import { ruleText, type ActivityInput, type DayRule, type ProfileData, type Routine } from '../../shared/types.ts';
import { api, call } from '../lib/api.ts';
import { busyDays } from '../lib/calendar.ts';
import { readFile } from '../lib/importers.ts';
import { Field, Sheet, useData } from '../ui/kit.tsx';
import { PhotoEditor } from '../ui/Photo.tsx';
import { Roster } from './Roster.tsx';
import { ProfileForm } from './ProfileForm.tsx';

const stamp = (iso: string) => new Date(iso).toLocaleString('de-DE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
type View = 'menu' | 'profile' | 'photo' | 'days' | 'shifts' | 'garmin' | 'watch' | 'files' | 'calendar' | 'family';

export function Settings({ open, onClose, onLogout }: { open: boolean; onClose: () => void; onLogout: () => void }) {
  const [view, setView] = useState<View>('menu'); const { data, setData, toast } = useData(); const c = data.connection; const w = data.intervals;
  const close = () => { onClose(); setTimeout(() => setView('menu'), 300); };
  const title: Record<View, string> = { menu: 'Einstellungen', profile: 'Profil', photo: 'Profilfoto', days: 'Feste Tage und Termine', shifts: 'Dienstplan', garmin: 'Garmin Connect', watch: 'Training auf Uhr und Zwift', files: 'Zwift und Dateien', calendar: 'Kalender', family: 'Familie und Daten' };
  const items: [View, string, string][] = [
    ['profile', 'Profil', `${data.profile.name}, höchstens ${String(data.profile.hours_max).replace('.', ',')} h pro Woche`],
    ['photo', 'Profilfoto', data.profile.photo ? 'Ändern oder entfernen' : 'Noch keins'],
    ['shifts', 'Dienstplan', data.shifts.length ? `Eingetragen bis ${fmtDay(data.shifts.at(-1)!.date)}` : 'Foto hochladen, der Plan richtet sich nach deinen Schichten'],
    ['days', 'Feste Tage und Termine', [...data.profile.day_rules.map((r, i) => r && `${WD_SHORT[i]}: ${ruleText(r)}`), ...data.profile.routines.map((r) => `${WD_SHORT[r.day]}: ${r.label}`)].filter(Boolean).join(', ') || 'Keine Vorgaben'],
    ['garmin', 'Garmin Connect', c ? (c.status === 'error' ? c.message ?? 'Gestört' : `Verbunden, zuletzt ${c.last_sync ? stamp(c.last_sync) : 'nie'}`) : 'Nicht verbunden'],
    ['watch', 'Training auf Uhr und Zwift', w ? (w.status === 'error' ? w.message ?? 'Gestört' : `Verbunden, ${w.sent} ${w.sent === 1 ? 'Einheit' : 'Einheiten'} gesendet`) : 'Nicht verbunden'],
    ['files', 'Zwift und Dateien', 'Fahrten über Garmin oder als Datei'],
    ['calendar', 'Kalender', data.profile.calendar_url ? (data.calendar_synced ? `Verbunden, zuletzt ${stamp(data.calendar_synced)}` : 'Verbunden') : 'Nicht verbunden'],
    ['family', 'Familie und Daten', 'Passwort, Sicherung, Abmelden']];
  return <Sheet open={open} title={title[view]} onClose={close}>
    {view !== 'menu' && <button className="soft" style={{ justifySelf: 'start', minHeight: 36 }} onClick={() => setView('menu')}>Zurück zur Übersicht</button>}
    {view === 'menu' && <ul className="list">{items.map(([v, t, s]) => <li key={v}><button style={{ width: '100%', minHeight: 48 }} onClick={() => setView(v)}><span style={{ fontWeight: 600, display: 'block' }}>{t}</span><span className="soft small">{s}</span></button></li>)}</ul>}
    {view === 'profile' && <ProfileView onDone={() => setView('menu')} />}
    {view === 'photo' && <PhotoEditor profile={data.profile} onSaved={async () => { setData(await api.profile(data.profile.id)); toast('Profilfoto aktualisiert.'); setView('menu'); }} />}
    {view === 'days' && <Days onDone={() => setView('menu')} />}
    {view === 'shifts' && <Roster onDone={() => setView('menu')} />}
    {view === 'garmin' && <Garmin />}{view === 'watch' && <Watch />}{view === 'files' && <Files />}{view === 'calendar' && <Calendar />}{view === 'family' && <Family onLogout={onLogout} onClose={close} />}
  </Sheet>;
}

function ProfileView({ onDone }: { onDone: () => void }) {
  const { data, setData, toast, send } = useData(); const [sure, setSure] = useState(false);
  const week = monday(todayIn()); const [start, setStart] = useState(addDays(week, 7));
  return <><ProfileForm profile={data.profile} label="Profil speichern" onSave={async (b) => { setData(await call<ProfileData>('PUT', `profiles/${data.profile.id}`, b)); toast('Gespeichert. Dein Plan ist angepasst.'); onDone(); }} />
    <div className="stack"><h3>Plan neu beginnen</h3><p className="soft">Startet mit Belastungswoche 1 und richtet den Umfang nach deinen letzten vier Wochen. Verschobene Einheiten gehen dabei verloren.</p><Field label="Beginn"><select value={start} onChange={(e) => { setStart(e.target.value); setSure(false); }}>{Array.from({ length: 9 }, (_, i) => addDays(week, 7 * i)).filter((d) => d <= addDays(todayIn(), 56)).map((d, i) => <option key={d} value={d}>{i === 0 ? 'Diese Woche' : fmtLong(d)}</option>)}</select></Field><button className="btn" onClick={async () => { if (!sure) return setSure(true); if (await send('POST', '/plan', { start }, start > todayIn() ? `Dein Plan beginnt am ${fmtLong(start)}.` : 'Dein Plan beginnt neu.')) onDone(); }}>{sure ? 'Wirklich neu beginnen?' : 'Plan neu beginnen'}</button></div></>;
}

const RULES: DayRule[] = [null, 'swim', 'bike', 'run', 'strength', 'off'];
function Days({ onDone }: { onDone: () => void }) {
  const { data, send } = useData(); const p = data.profile; const [rules, setRules] = useState(p.day_rules); const [fixed, setFixed] = useState(p.routines); const [busy, setBusy] = useState(false);
  const edit = (i: number, x: Partial<Routine>) => setFixed(fixed.map((r, n) => (n === i ? { ...r, ...x } : r)));
  return <form onSubmit={async (e) => { e.preventDefault(); setBusy(true); const ok = await send('PUT', '', { ...p, day_rules: rules, routines: fixed }, 'Gespeichert. Dein Plan ist angepasst.'); setBusy(false); if (ok) onDone(); }}>
    <p className="soft">Gilt nur für {p.name}. Der Plan verteilt die übrigen Einheiten auf die anderen Tage. Selbst umgelegte Einheiten bleiben, wo sie sind.</p>
    {WD_LONG.map((d, i) => <Field key={d} label={d}><select value={rules[i] ?? ''} onChange={(e) => setRules(rules.map((r, n) => (n === i ? ((e.target.value || null) as DayRule) : r)))}>{RULES.map((r) => <option key={r ?? ''} value={r ?? ''}>{ruleText(r)}</option>)}</select></Field>)}
    <div className="stack"><h3>Jede Woche fest</h3><p className="soft">Zum Beispiel Yoga oder ein Vereinstraining. Steht jede Woche im Plan und zählt zum Umfang. Fällt der Termin in einen Dienst, entfällt er.</p>
      {fixed.map((r, i) => <div key={i} className="panel stack"><Field label="Termin"><input required maxLength={40} value={r.label} onChange={(e) => edit(i, { label: e.target.value })} placeholder="Zum Beispiel Yoga" /></Field>
        <div className="pair"><Field label="Wochentag"><select value={r.day} onChange={(e) => edit(i, { day: +e.target.value })}>{WD_LONG.map((d, n) => <option key={d} value={n}>{d}</option>)}</select></Field><Field label="Beginn"><input type="time" required value={r.time} onChange={(e) => edit(i, { time: e.target.value })} /></Field></div>
        <div className="pair"><Field label="Dauer"><select value={r.minutes} onChange={(e) => edit(i, { minutes: +e.target.value })}>{[30, 45, 60, 75, 90, 120].map((n) => <option key={n} value={n}>{n} min</option>)}</select></Field><button type="button" className="btn bad" onClick={() => setFixed(fixed.filter((_, n) => n !== i))}>Entfernen</button></div></div>)}
      {fixed.length < 10 && <button type="button" className="btn" onClick={() => setFixed([...fixed, { day: 0, label: '', time: '19:00', minutes: 60 }])}>Termin hinzufügen</button>}</div>
    <button className="btn main fill" disabled={busy}>{busy ? 'Wird gespeichert …' : 'Speichern'}</button></form>;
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

function Watch() {
  const { data, send } = useData(); const w = data.intervals; const [key, setKey] = useState(''); const [busy, setBusy] = useState(false); const [sure, setSure] = useState(false);
  const go = async (m: string, path: string, body: unknown, msg?: string) => { setBusy(true); const ok = await send(m, path, body, msg); setBusy(false); return ok; };
  const max = data.profile.hr_max; const out = (href: string, text: string) => <a href={href} target="_blank" rel="noreferrer">{text}</a>;
  return <>
    <p className="soft">Deine Lauf- und Radeinheiten der nächsten zwei Wochen gehen an den kostenlosen Dienst Intervals.icu. Der gibt sie an Garmin und Zwift weiter, dort erscheinen jeweils die nächsten Tage. Übertragen wird nur der Plan, keine Trainings und kein Gewicht.</p>
    {w && <div className="stack"><p className={w.status === 'error' ? 'err' : ''}>{w.status === 'error' ? w.message : `Verbunden. ${w.sent} Einheiten gesendet, zuletzt ${w.last_sync ? stamp(w.last_sync) : 'noch nie'}. Änderungen am Plan gehen von selbst mit.`}</p>
      <button className="btn main" disabled={busy} onClick={() => go('POST', '/intervals/sync', {})}>{busy ? 'Wird gesendet …' : 'Jetzt senden'}</button>
      <button className="btn bad" disabled={busy} onClick={async () => { if (!sure) return setSure(true); await go('DELETE', '/intervals', {}, 'Getrennt. Kommende Einheiten werden dort entfernt.'); setSure(false); }}>{sure ? 'Wirklich trennen?' : 'Verbindung trennen'}</button></div>}
    {(!w || w.status === 'error') && <form onSubmit={async (e) => { e.preventDefault(); if (await go('PUT', '/intervals', { key }, 'Verbunden. Dein Plan ist unterwegs.')) setKey(''); }}>
      <ol className="steps"><li><b>1. Schritt</b><span>Bei {out('https://intervals.icu', 'Intervals.icu')} ein eigenes Konto für {data.profile.name} anlegen.</span></li>
        <li><b>2. Schritt</b><span>Dort in den {out('https://intervals.icu/settings', 'Einstellungen')} Garmin und Zwift verbinden und bei Garmin „Upload planned workouts“ einschalten.</span></li>
        <li><b>3. Schritt</b><span>Den Maximalpuls eintragen{max ? ` (${max})` : ''}, denn die Laufeinheiten richten sich danach.</span></li>
        <li><b>4. Schritt</b><span>Ganz unten in den Einstellungen den API-Schlüssel erzeugen und hier einfügen.</span></li></ol>
      <Field label="API-Schlüssel"><input type="password" required value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" autoCapitalize="none" /></Field>
      <button className="btn main fill" disabled={busy}>{busy ? 'Wird geprüft …' : 'Verbinden und senden'}</button></form>}
    <p className="soft small">Schwimmen und Athletik bleiben in der App. Selbst verschobene Einheiten ändern sich auch auf der Uhr.</p>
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
  return <><div className="stack"><h3>Sicherung</h3><p className="soft">Alle Profile, Trainings, Gewichte und Wettkämpfe als Datei. Passwort und Zugänge zu Garmin und Intervals.icu sind nicht enthalten, Profilfotos auch nicht.</p><a className="btn" style={{ textDecoration: 'none', color: 'inherit' }} href="/api/export" download>Sicherung herunterladen</a></div>
    <form onSubmit={async (e) => { e.preventDefault(); setErr(''); try { await call('PUT', 'password', { old, password: pw }); setOld(''); setPw(''); toast('Passwort geändert. Andere Geräte melden sich neu an.'); } catch (x) { setErr((x as Error).message); } }}><h3>Familienpasswort ändern</h3><Field label="Bisheriges Passwort"><input type="password" required value={old} onChange={(e) => setOld(e.target.value)} autoComplete="current-password" /></Field><Field label="Neues Passwort" hint="Mindestens 10 Zeichen"><input type="password" required value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" /></Field>{err && <p className="err" role="alert">{err}</p>}<button className="btn">Passwort ändern</button></form>
    <button className="btn" onClick={onLogout}>Dieses Gerät abmelden</button>
    <form onSubmit={async (e) => { e.preventDefault(); try { await call('DELETE', `profiles/${data.profile.id}`); onClose(); leave(); } catch (x) { toast((x as Error).message); } }}><h3>Profil löschen</h3><Field label={`Zum Bestätigen „${data.profile.name}“ eingeben`} hint="Alle Daten dieses Profils werden endgültig entfernt."><input value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" /></Field><button className="btn bad" disabled={name.trim() !== data.profile.name}>Profil endgültig löschen</button></form></>;
}
