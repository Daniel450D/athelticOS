import { useState } from 'react';
import type { Level, Profile } from '../../shared/types.ts';
import { Field, numStr, parseNum, Seg } from '../ui/kit.tsx';

export function ProfileForm({ profile, onSave, label }: { profile?: Profile; onSave: (body: unknown) => Promise<unknown>; label: string }) {
  const [f, set] = useState({
    name: profile?.name ?? '', birth_year: numStr(profile?.birth_year), height_cm: numStr(profile?.height_cm), weight: '', target_weight: numStr(profile?.target_weight),
    hours_max: numStr(profile?.hours_max ?? 7), hr_max: numStr(profile?.hr_max), ftp: numStr(profile?.ftp),
  });
  const [level, setLevel] = useState<Level>(profile?.level ?? 'fortgeschritten');
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const inp = (k: keyof typeof f, mode: 'decimal' | 'numeric' = 'numeric') => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => set({ ...f, [k]: e.target.value }), inputMode: mode, autoComplete: 'off' });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr('');
    const { name, ...nums } = f; const out: Record<string, unknown> = { name, level, calendar_url: profile?.calendar_url ?? null };
    for (const [k, v] of Object.entries(nums)) { const n = parseNum(v); if (Number.isNaN(n)) return setErr('Bitte nur Zahlen eintragen, zum Beispiel 72,5.'); out[k] = n; }
    setBusy(true);
    try { await onSave(out); } catch (x) { setErr((x as Error).message); }
    setBusy(false);
  };
  return (
    <form onSubmit={submit}>
      <Field label="Name"><input value={f.name} onChange={(e) => set({ ...f, name: e.target.value })} required maxLength={40} autoComplete="off" /></Field>
      <div className="pair"><Field label="Geburtsjahr"><input {...inp('birth_year')} placeholder="1985" /></Field><Field label="Größe in cm"><input {...inp('height_cm', 'decimal')} placeholder="178" /></Field></div>
      <div className="pair">{!profile && <Field label="Gewicht in kg"><input {...inp('weight', 'decimal')} placeholder="72,5" /></Field>}<Field label="Zielgewicht in kg"><input {...inp('target_weight', 'decimal')} placeholder="Optional" /></Field></div>
      <Field label="Höchstens Stunden pro Woche" hint="Der Plan steigert sich bis hierhin und geht nie darüber."><input {...inp('hours_max', 'decimal')} required /></Field>
      <div className="field"><span>Trainingsniveau</span><Seg label="Trainingsniveau" value={level} onChange={setLevel} options={[['einstieg', 'Einstieg'], ['fortgeschritten', 'Geübt'], ['erfahren', 'Erfahren']]} /></div>
      <div className="pair"><Field label="Maximalpuls"><input {...inp('hr_max')} placeholder="Optional" /></Field><Field label="FTP in Watt"><input {...inp('ftp')} placeholder="Optional" /></Field></div>
      <p className="soft small">Mit Maximalpuls und FTP zeigt der Plan konkrete Puls- und Wattbereiche. Die FTP findest du in Zwift unter deinem Profil.</p>
      {err && <p className="err" role="alert">{err}</p>}
      <button className="btn main fill" disabled={busy}>{busy ? 'Wird gespeichert …' : label}</button>
    </form>
  );
}
