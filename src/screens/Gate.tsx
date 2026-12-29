import { useState } from 'react';
import { call } from '../lib/api.ts';
import { Field } from '../ui/kit.tsx';

export function Gate({ setup, onDone }: { setup: boolean; onDone: () => void }) {
  const [pw, setPw] = useState(''); const [again, setAgain] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr('');
    if (setup && pw.length < 10) return setErr('Das Passwort braucht mindestens 10 Zeichen.');
    if (setup && pw !== again) return setErr('Die beiden Passwörter sind verschieden.');
    setBusy(true);
    try { await call('POST', setup ? 'setup' : 'login', { password: pw }); onDone(); } catch (x) { setErr((x as Error).message); setBusy(false); }
  };
  return (
    <main className="gate">
      <div className="stack"><h1>{setup ? 'Euer Familienpasswort' : 'Willkommen zurück'}</h1>
        <p className="soft">{setup ? 'Es schützt eure Trainings- und Gewichtsdaten. Alle in der Familie melden sich damit einmal pro Gerät an.' : 'Melde dieses Gerät mit dem Familienpasswort an.'}</p></div>
      <form onSubmit={submit}>
        <input type="text" name="username" autoComplete="username" value="familie" readOnly hidden />
        <Field label="Passwort" hint={setup ? 'Mindestens 10 Zeichen' : undefined}><input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete={setup ? 'new-password' : 'current-password'} required /></Field>
        {setup && <Field label="Passwort wiederholen"><input type="password" value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" required /></Field>}
        {err && <p className="err" role="alert">{err}</p>}
        <button className="btn main fill" disabled={busy}>{busy ? 'Einen Moment …' : setup ? 'Passwort festlegen' : 'Anmelden'}</button>
      </form>
    </main>
  );
}
