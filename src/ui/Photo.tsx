import { useEffect, useRef, useState, type PointerEvent } from 'react';
import type { Profile } from '../../shared/types.ts';
import { call } from '../lib/api.ts';

const SIZE = 640;
export const photoUrl = (p: Profile) => `/api/profiles/${p.id}/photo?v=${p.photo}`;

/** Rundes Profilfoto, ohne Foto der Anfangsbuchstabe. */
export const Face = ({ p, className = '' }: { p: Profile; className?: string }) => (
  <span className={`face ${className}`} aria-hidden="true">{p.photo ? <img src={photoUrl(p)} alt="" decoding="async" /> : p.name.slice(0, 1).toUpperCase()}</span>
);

export const load = async (f: File): Promise<HTMLImageElement> => {
  const src = await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = no; r.readAsDataURL(f); });
  const im = new Image(); im.src = src; await im.decode(); return im;
};
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Foto wählen, Ausschnitt mit den Fingern setzen, verkleinert speichern. Das Original verlässt das Gerät nicht. */
export function PhotoEditor({ profile, onSaved }: { profile: Profile; onSaved: () => void | Promise<void> }) {
  const [im, setIm] = useState<HTMLImageElement | null>(null); const [view, setView] = useState({ x: 0, y: 0, z: 1 });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null); const fingers = useRef(new Map<number, { x: number; y: number }>());
  const w = im?.naturalWidth ?? 1; const h = im?.naturalHeight ?? 1; const side = Math.min(w, h) / view.z;
  useEffect(() => { fingers.current.clear(); }, [im]);

  const place = (f: (v: typeof view) => typeof view) => setView((old) => {
    const n = f(old); const z = clamp(n.z, 1, 5); const half = Math.min(w, h) / z / 2;
    return { z, x: clamp(n.x, half, w - half), y: clamp(n.y, half, h - half) };
  });
  const pick = async (f?: File) => {
    if (!f) return; setErr('');
    try { const i = await load(f); const s = Math.min(i.naturalWidth, i.naturalHeight); setView({ x: i.naturalWidth / 2, y: s / 2, z: 1 }); setIm(i); }
    catch { setErr('Dieses Bild lässt sich nicht öffnen. Bitte nimm ein JPEG oder PNG.'); }
  };
  const move = (e: PointerEvent) => {
    const all = fingers.current; const from = all.get(e.pointerId); if (!from || !box.current) return;
    const to = { x: e.clientX, y: e.clientY }; const other = [...all].find(([id]) => id !== e.pointerId)?.[1];
    const zoom = other ? Math.hypot(to.x - other.x, to.y - other.y) / Math.max(1, Math.hypot(from.x - other.x, from.y - other.y)) : 1;
    const n = all.size; const px = box.current.clientWidth; all.set(e.pointerId, to);
    place((v) => { const k = Math.min(w, h) / v.z / px / n; return { x: v.x - (to.x - from.x) * k, y: v.y - (to.y - from.y) * k, z: v.z * zoom }; });
  };
  const up = (e: PointerEvent) => { fingers.current.delete(e.pointerId); };
  const run = async (method: string, body?: unknown) => {
    setBusy(true); setErr('');
    try { await call(method, `profiles/${profile.id}/photo`, body); await onSaved(); } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };
  const save = () => {
    const c = document.createElement('canvas'); c.width = c.height = SIZE; const g = c.getContext('2d')!;
    g.imageSmoothingQuality = 'high'; g.fillStyle = '#0b1730'; g.fillRect(0, 0, SIZE, SIZE);
    g.drawImage(im!, view.x - side / 2, view.y - side / 2, side, side, 0, 0, SIZE, SIZE);
    return run('PUT', { image: c.toDataURL('image/jpeg', 0.86).split(',')[1] });
  };

  return (
    <div className="stack photo-edit">
      {im ? <>
        <div ref={box} className="crop" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); if (fingers.current.size < 2) fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); }} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          <img src={im.src} alt="" draggable={false} style={{ width: `${(w / side) * 100}%`, height: `${(h / side) * 100}%`, left: `${(-(view.x - side / 2) / side) * 100}%`, top: `${(-(view.y - side / 2) / side) * 100}%` }} />
        </div>
        <label className="zoom"><span className="soft small">Größe</span><input type="range" min={1} max={5} step={0.01} value={view.z} onChange={(e) => { const z = +e.target.value; place((v) => ({ ...v, z })); }} /></label>
        <p className="soft small">Schiebe das Gesicht mit dem Finger in den Kreis.</p>
        <button className="btn main fill" disabled={busy} onClick={save}>{busy ? 'Wird gespeichert …' : 'Foto speichern'}</button>
      </> : <Face p={profile} className="big" />}
      <label className={`btn ${im ? '' : 'main'}`} style={{ cursor: 'pointer' }}>{im || profile.photo ? 'Anderes Foto wählen' : 'Foto wählen'}
        <input type="file" accept="image/*" disabled={busy} onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} style={{ position: 'absolute', opacity: 0, width: 1, height: 1 }} /></label>
      {!im && profile.photo && <button className="btn bad" disabled={busy} onClick={() => run('DELETE')}>Foto entfernen</button>}
      {err && <p className="err" role="alert">{err}</p>}
      <p className="soft small">Das Foto liegt in eurer Datenbank und ist nur nach der Anmeldung mit dem Familienpasswort zu sehen.</p>
    </div>
  );
}
