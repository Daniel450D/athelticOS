import { useRef, useState } from 'react';
import { addDays, fmtDay, monday, todayIn, WD_LONG, weekday } from '../../shared/dates.ts';
import type { RosterReading } from '../../shared/shifts.ts';
import type { Shift } from '../../shared/types.ts';
import { call } from '../lib/api.ts';
import { Field, Seg, useData } from '../ui/kit.tsx';
import { load } from '../ui/Photo.tsx';

const EDGE = 2600;
/** Verkleinert das Foto nur so weit, dass kleine Schrift lesbar bleibt. */
async function shrink(f: File): Promise<string> {
  const im = await load(f); const k = Math.min(1, EDGE / Math.max(im.naturalWidth, im.naturalHeight));
  const c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
  const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, c.width, c.height);
  return [0.88, 0.75, 0.6].map((q) => c.toDataURL('image/jpeg', q)).find((u) => u.length < 3_500_000) ?? c.toDataURL('image/jpeg', 0.4);
}
type Day = Shift & { text?: string };
const span = (w: string) => `${fmtDay(w)} bis ${fmtDay(addDays(w, 6))}`;

export function Roster({ onDone }: { onDone: () => void }) {
  const { data, send } = useData(); const p = data.profile; const now = todayIn(); const cur = monday(now);
  const [weeks, setWeeks] = useState([addDays(cur, 7)]);
  const [days, setDays] = useState<Record<string, Day>>(() => Object.fromEntries(data.shifts.map((s) => [s.date, s])));
  const [name, setName] = useState(p.name); const [photo, setPhoto] = useState(''); const [big, setBig] = useState(true);
  const [busy, setBusy] = useState<'' | 'read' | 'save'>(''); const [err, setErr] = useState(''); const [note, setNote] = useState('');
  const result = useRef<HTMLDivElement>(null);
  const all = weeks.flatMap((w) => Array.from({ length: 7 }, (_, i) => addDays(w, i)));
  const half = all.filter((d) => days[d] && (!days[d].start !== !days[d].end || (days[d].start && days[d].start === days[d].end)));
  const sick = note && all.some((d) => /krank/i.test(days[d]?.text ?? ''));

  const read = async (image: string) => {
    setBusy('read'); setErr(''); setNote('');
    try {
      const r = await call<RosterReading>('POST', `profiles/${p.id}/shifts/read`, { image: image.split(',')[1], name });
      const fresh = r.days.filter((d) => d.date >= cur);
      if (r.ambiguous) setErr(`„${name}“ passt zu mehreren Personen auf dem Plan. Bitte gib Vor- und Nachnamen ein und lies noch einmal ab.`);
      else if (!r.days.length) setErr(r.row ? 'Die Zeile ist gefunden, aber die Dienste sind nicht lesbar. Ein geraderes, schärferes Foto hilft.' : `„${name}“ ist auf dem Foto nicht zu finden. Schreib den Namen wie auf dem Plan und lies noch einmal ab.`);
      else if (!fresh.length) setErr(`Dieser Plan ist schon vorbei (${span(monday(r.days[0].date))}).`);
      else {
        const w = [...new Set(fresh.map((d) => monday(d.date)))]; const span7 = w.flatMap((x) => Array.from({ length: 7 }, (_, i) => addDays(x, i)));
        const next = { ...days };
        // Tage, die der Plan nicht hergibt, bleiben offen statt geraten zu werden.
        for (const d of span7) delete next[d];
        for (const d of fresh) next[d.date] = d;
        const gaps = span7.length - fresh.length;
        setDays(next); setWeeks(w);
        setNote(`Abgelesen aus der Zeile „${r.row || name}“.${gaps ? ` ${gaps === 1 ? 'Ein Tag war' : `${gaps} Tage waren`} nicht sicher lesbar, bitte ergänzen.` : ''} Vergleiche jeden Tag kurz mit dem Foto.`);
        setTimeout(() => result.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 80);
      }
    } catch (e) { setErr((e as Error).message); }
    setBusy('');
  };
  const pick = async (f?: File) => {
    if (!f) return; setErr(''); setNote(''); let u = '';
    try { u = await shrink(f); } catch { return setErr('Dieses Bild lässt sich nicht öffnen. Bitte nimm ein JPEG oder PNG.'); }
    setPhoto(u); await read(u);
  };
  const set = (d: string, x: Partial<Day>) => setDays((o) => ({ ...o, [d]: { ...(o[d] ?? { date: d, start: null, end: null }), ...x } }));
  const save = async () => {
    setBusy('save');
    const list = all.filter((d) => days[d]).map((d) => ({ date: d, start: days[d].start, end: days[d].end }));
    let ok = true;
    // Je Woche speichern, damit Wochen dazwischen unberührt bleiben.
    for (const w of weeks) if (ok) ok = await send('PUT', '/shifts', { from: w, to: addDays(w, 6), days: list.filter((x) => monday(x.date) === w) }, w === weeks.at(-1) ? 'Dienste gespeichert. Dein Plan ist angepasst.' : undefined);
    setBusy(''); if (ok) onDone();
  };
  const ready = !busy && !!name.trim();

  return <>
    <p className="soft">Fotografiere den Schichtplan möglichst gerade, mit der Kopfzeile und deinem Namen im Bild. Die App sucht deine Zeile heraus. Gespeichert wird erst, wenn du die Dienste geprüft hast.</p>
    <Field label="Name auf dem Plan" hint="Bei gleichen Namen bitte Vor- und Nachnamen eingeben."><input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} autoComplete="off" /></Field>
    <div className="stack">
      <label className={`btn ${photo ? '' : 'main'}`} style={{ cursor: 'pointer', opacity: ready ? 1 : 0.6 }}>{busy === 'read' ? 'Dienste werden abgelesen …' : photo ? 'Anderes Foto wählen' : 'Foto vom Schichtplan wählen'}
        <input type="file" accept="image/*" disabled={!ready} onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} style={{ position: 'absolute', opacity: 0, width: 1, height: 1 }} /></label>
      {photo && busy !== 'read' && <button className="btn" disabled={!ready} onClick={() => read(photo)}>Noch einmal ablesen</button>}
      <p className="soft small">Zum Ablesen geht das Foto einmal an die Bilderkennung von Cloudflare, wo auch diese App läuft. Die App speichert das Foto nicht, nur deine eigenen Dienste.</p>
      {err && <p className="err" role="alert">{err}</p>}
    </div>
    <div className="stack" ref={result} style={{ scrollMarginTop: 8 }}>
      {note && <p role="status">{note}</p>}
      {photo && <><div className="plan-photo"><img src={photo} alt="Dein Foto vom Schichtplan" style={{ width: big ? '220%' : '100%' }} /></div><button className="soft small" style={{ justifySelf: 'start', minHeight: 36, textDecoration: 'underline' }} onClick={() => setBig(!big)}>{big ? 'Ganzes Foto zeigen' : 'Foto vergrößern'}</button></>}
      <Field label="Woche"><select value={weeks.length > 1 ? '' : weeks[0]} onChange={(e) => { setWeeks([e.target.value]); setNote(''); }}>{weeks.length > 1 && <option value="" disabled>{weeks.length} Wochen vom Foto</option>}{[...new Set([...Array.from({ length: 9 }, (_, i) => addDays(cur, 7 * i)), ...weeks])].sort().map((w) => <option key={w} value={w}>{w === cur ? 'Diese Woche' : span(w)}</option>)}</select></Field>
      <div>{all.map((d) => { const x = days[d]; const wd = WD_LONG[weekday(d)]; return <div key={d} className="shift">
        <div className="between"><span><b style={{ display: 'block' }}>{wd}</b><span className="soft small">{fmtDay(d)}{!x ? ', noch offen' : x.text && !x.start ? `, auf dem Plan: ${x.text}` : ''}</span></span>
          <Seg label={`${wd}, ${fmtDay(d)}`} value={!x ? '' : x.start || x.end ? 'on' : 'off'} options={[['on', 'Dienst'], ['off', 'Frei']]} onChange={(v) => set(d, v === 'off' ? { start: null, end: null } : { start: x?.start ?? '06:00', end: x?.end ?? '14:00' })} /></div>
        {x && (x.start || x.end) && <div className="pair"><input className="time" type="time" aria-label={`${wd}, Beginn`} value={x.start ?? ''} onChange={(e) => set(d, { start: e.target.value || null })} /><input className="time" type="time" aria-label={`${wd}, Ende`} value={x.end ?? ''} onChange={(e) => set(d, { end: e.target.value || null })} /></div>}
      </div>; })}</div>
      {sick && <p className="soft">Auf dem Plan steht Krankheit. Wenn du auch beim Training pausierst, sperr die Tage im Plan über „Tage sperren“.</p>}
      {half.length > 0 && <p className="err">Bitte Beginn und Ende prüfen: {half.map(fmtDay).join(', ')}.</p>}
    </div>
    <button className="btn main fill" disabled={!!busy || half.length > 0} onClick={save}>{busy === 'save' ? 'Wird gespeichert …' : 'Dienste speichern'}</button>
  </>;
}
