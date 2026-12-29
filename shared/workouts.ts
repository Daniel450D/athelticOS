import { groupOf } from './types.ts';
import type { Level, Phase, RaceType, Slot, Step, Target, Work } from './types.ts';

interface Ctx {
  slot: Slot; minutes: number;
  /** 1–3 = Belastungswoche, 0 = Erholung/Tapering */
  step: number;
  phase: Phase; raceType: RaceType | null; level: Level; ftp: number | null; hrMax: number | null; variant: number;
}

const watts = (c: Ctx, lo: number, hi: number) =>
  c.ftp ? `${lo}–${hi} % FTP (${Math.round((c.ftp * lo) / 100)}–${Math.round((c.ftp * hi) / 100)} W)` : `${lo}–${hi} % FTP`;
const pulse = (c: Ctx, lo: number, hi: number) =>
  c.hrMax ? `Puls ${Math.round((c.hrMax * lo) / 100)}–${Math.round((c.hrMax * hi) / 100)}` : `${lo}–${hi} % Maximalpuls`;

const hr = (lo: number, hi: number): Target => ['hr', lo, hi];
const ftp = (lo: number, hi: number): Target => ['ftp', lo, hi];
const one = (kind: Work['kind'], min: number, target: Target): Work => ({ kind, sec: Math.round(min * 60), target });
const reps = (n: number, sec: number, target: Target, restSec: number, rest: Target): Work => ({ kind: 'interval', reps: n, sec, target, rest: { sec: restSec, target: rest } });

const REPS: Record<Level, number> = { einstieg: 0.75, fortgeschritten: 1, erfahren: 1.3 };

/** Name der lockeren Fassung einer Tempoeinheit */
export const softTitle = (slot: Slot) => (slot === 'runq' ? 'Lockerer Lauf' : 'Lockeres Rollen');

export function buildSteps(c: Ctx): Step[] {
  const hard = c.step > 0;
  const s = Math.max(1, c.step);
  const focus = c.raceType ? groupOf(c.raceType) : 'tri';
  // Zügige Abschnitte in langen Einheiten nur dort, wo das Ziel sie braucht
  const push = hard && c.phase === 'wettkampf' && focus !== 'bike' && focus !== 'swim';
  switch (c.slot) {
    case 'recovery':
      return [
        { label: '20 min', detail: `Sehr locker rollen oder spazieren, ${pulse(c, 50, 65)}` },
        { label: '10 min', detail: 'Mobilität: Hüftbeuger, Waden, Brustwirbelsäule' },
      ];
    case 'longrun':
      return [
        { label: `${c.minutes - (push ? 5 * s + 5 : 5)} min`, detail: `Gleichmäßig und ruhig, ${pulse(c, 65, 75)}. Du kannst dich noch unterhalten.`, work: [one('active', c.minutes - (push ? 5 * s + 5 : 5), hr(65, 75))] },
        ...(push ? [{ label: `${5 * s} min`, detail: `Endbeschleunigung im geplanten Renntempo, ${pulse(c, 80, 86)}`, work: [one('interval', 5 * s, hr(80, 86))] }] : []),
        { label: '5 min', detail: 'Austraben und gehen', work: [one('cooldown', 5, hr(50, 65))] },
      ];
    case 'longride': {
      const block = Math.min(20, Math.max(8, Math.round(c.minutes / 12)));
      const base = c.minutes - 25;
      // Zwischen den Blöcken bleibt mindestens halb so viel lockere Zeit.
      const n = hard && c.phase !== 'grundlage' && focus !== 'run' ? Math.min(s + 1, Math.floor(base / (block * 1.5))) : 0;
      return [
        { label: '15 min', detail: `Einrollen, ${watts(c, 50, 60)}`, work: [one('warmup', 15, ftp(50, 60))] },
        { label: `${base} min`, detail: `Grundlage, ${watts(c, 60, 72)}${n ? `, darin ${n} × ${block} min bei ${watts(c, 78, 85)}` : ''}`,
          work: [n ? reps(n, block * 60, ftp(78, 85), Math.round((base / n - block) * 60), ftp(60, 72)) : one('active', base, ftp(60, 72))] },
        { label: '10 min', detail: 'Ausrollen', work: [one('cooldown', 10, ftp(45, 55))] },
      ];
    }
    case 'brick':
      return [{ label: `${c.minutes} min`, detail: 'Direkt vom Rad in die Laufschuhe. Die ersten 5 min bewusst kurz und schnell treten, dann Renntempo finden.', work: [one('active', c.minutes, hr(75, 86))] }];
    case 'bikeq': {
      if (c.phase === 'rennwoche') return [
        { label: '30 min', detail: `Locker, ${watts(c, 55, 68)}`, work: [one('warmup', 30, ftp(55, 68))] },
        { label: '5 × 1 min', detail: `Renntempo, dazwischen 1 min locker`, work: [reps(5, 60, ftp(88, 98), 60, ftp(50, 60))] },
        { label: '5 min', detail: 'Ausrollen', work: [one('cooldown', 5, ftp(45, 55))] }];
      if (!hard) return [{ label: `${c.minutes} min`, detail: `Locker rollen, ${watts(c, 55, 68)}, hohe Trittfrequenz`, work: [one('active', c.minutes, ftp(55, 68))] }];
      const main = c.minutes - 20;
      const n = Math.max(2, Math.min(s + 2, Math.floor(main / 7)));
      const on = Math.max(4, Math.floor(main / n) - 3);
      const [lo, hi] = c.phase === 'grundlage' ? [80, 88] : c.phase === 'wettkampf' ? [95, 102] : [90, 97];
      return [
        { label: `${c.minutes - 8 - n * (on + 3)} min`, detail: `Einfahren, ${watts(c, 50, 70)}`, work: [one('warmup', c.minutes - 8 - n * (on + 3), ftp(50, 70))] },
        { label: `${n} × ${on} min`, detail: `${watts(c, lo, hi)}, dazwischen 3 min locker. Gut auf Zwift zu fahren.`, work: [reps(n, on * 60, ftp(lo, hi), 180, ftp(50, 60))] },
        { label: '8 min', detail: 'Ausfahren', work: [one('cooldown', 8, ftp(45, 55))] },
      ];
    }
    case 'runq': {
      if (c.phase === 'rennwoche') return [
        { label: '20 min', detail: 'Locker einlaufen', work: [one('warmup', 20, hr(65, 75))] }, { label: '4 × 1 min', detail: 'Renntempo, dazwischen 1 min traben', work: [reps(4, 60, hr(80, 90), 60, hr(60, 75))] }, { label: '7 min', detail: 'Auslaufen', work: [one('cooldown', 7, hr(60, 70))] }];
      if (!hard) return [{ label: `${c.minutes} min`, detail: `Locker, ${pulse(c, 65, 75)}`, work: [one('active', c.minutes, hr(65, 75))] }];
      if (c.phase === 'grundlage') return [
        { label: `${c.minutes - 12} min`, detail: `Locker, ${pulse(c, 65, 76)}`, work: [one('active', c.minutes - 12, hr(65, 76))] },
        { label: `${s + 3} × 20 s`, detail: 'Steigerungen, dazwischen 1 min traben', work: [reps(s + 3, 20, hr(75, 92), 60, hr(60, 76))] },
        { label: '5 min', detail: 'Auslaufen', work: [one('cooldown', 5, hr(60, 70))] }];
      const main = c.minutes - 18;
      const on = c.phase === 'wettkampf' ? 4 : 3;
      const n = Math.max(2, Math.min(s + 3, Math.floor(main / (on + 1.5))));
      return [
        { label: `${c.minutes - 8 - n * (on + 1.5)} min`.replace('.', ','), detail: 'Einlaufen, zum Schluss 3 kurze Steigerungen', work: [one('warmup', c.minutes - 8 - n * (on + 1.5), hr(60, 76))] },
        { label: `${n} × ${on} min`, detail: `Zügig, ${pulse(c, 85, 92)}, dazwischen 90 s traben`, work: [reps(n, on * 60, hr(85, 92), 90, hr(60, 75))] },
        { label: '8 min', detail: 'Auslaufen', work: [one('cooldown', 8, hr(60, 70))] }];
    }
    case 'easyrun':
      return [{ label: `${c.minutes} min`, detail: `Ganz locker, ${pulse(c, 62, 73)}`, work: [one('active', c.minutes, hr(62, 73))] }];
    case 'routine':
      return [{ label: `${c.minutes} min`, detail: 'Fester Termin. Zählt bei der Belastung mit, die übrige Woche ist entsprechend kürzer.' }];
    case 'opener':
      return [{ label: '15 min', detail: 'Locker laufen, 3 × 20 s Renntempo', work: [one('warmup', 11, hr(60, 75)), reps(3, 20, hr(75, 90), 60, hr(60, 75))] }, { label: '5 min', detail: 'Mobilität, dann Beine hoch' }];
    case 'swim': case 'swim2': {
      // grobe Schwimmgeschwindigkeit inklusive Pausen in Metern pro Minute
      const pace = { einstieg: 28, fortgeschritten: 36, erfahren: 44 }[c.level];
      const total = Math.round((c.minutes * pace) / 100) * 100;
      if (!hard || c.slot === 'swim2') return [
        { label: '200 m', detail: 'Einschwimmen, Atmung nach beiden Seiten' },
        { label: `${Math.max(4, Math.round((total - 400) / 100))} × 100 m`, detail: 'Im Wechsel Technik (Abschlag, Faust, Seitlage) und ruhiges Kraul, 20 s Pause' },
        { label: '200 m', detail: 'Ausschwimmen' }];
      const dist = c.phase === 'grundlage' ? 100 : 200;
      const reps = Math.max(2, Math.round((total - 600) / dist));
      return [
        { label: '300 m', detail: 'Einschwimmen, davon 100 m Technik' },
        { label: `${reps} × ${dist} m`, detail: `${c.phase === 'wettkampf' ? 'Renntempo' : 'Zügig und gleichmäßig'}, ${s === 3 ? 15 : s === 2 ? 20 : 25} s Pause. Alle 50 m einmal nach vorn schauen (Orientierung).` },
        { label: '200 m', detail: 'Ausschwimmen, Rücken' }];
    }
    case 'strength': {
      const f = REPS[c.level]; const sets = hard ? (s === 1 ? 3 : s === 2 ? 3 : 4) : 2;
      const n = (base: number) => Math.max(3, Math.round(base * f * (hard ? 1 + (s - 1) * 0.1 : 0.8)));
      const pull = c.level === 'einstieg' ? 'Rudern am Tisch oder an Ringen' : 'Klimmzüge';
      const push = c.level === 'einstieg' ? 'Liegestütze, Hände erhöht' : c.level === 'erfahren' ? 'Dips' : 'Liegestütze';
      const legs = c.level === 'erfahren' ? 'Pistol Squats je Seite' : 'Bulgarische Kniebeugen je Seite';
      return [
        { label: '5 min', detail: 'Aufwärmen: Armkreisen, Hüftkreisen, Hampelmänner' },
        { label: `${sets} × ${n(c.level === 'einstieg' ? 10 : 6)}`, detail: pull },
        { label: `${sets} × ${n(12)}`, detail: push },
        { label: `${sets} × ${n(c.level === 'erfahren' ? 5 : 9)}`, detail: legs },
        { label: `${sets} × ${n(12)}`, detail: 'Wadenheben einbeinig je Seite' },
        { label: `${sets} × ${n(25)} s`, detail: 'Hollow Hold' },
        { label: 'Pause', detail: '60–90 s zwischen den Sätzen, saubere Technik vor Wiederholungen' },
      ];
    }
    case 'strength2': {
      const sec = Math.round((30 + 5 * s) * REPS[c.level]);
      return [
        { label: `3 × ${sec} s`, detail: 'Unterarmstütz' },
        { label: `2 × ${sec} s`, detail: 'Seitstütz je Seite' },
        { label: '3 × 10', detail: 'Glute Bridge einbeinig je Seite' },
        { label: '3 × 10', detail: 'Bird Dog, langsam' },
        { label: '2 × 40 s', detail: 'Einbeinstand mit geschlossenen Augen' }];
    }
    case 'race':
      return [
        { label: 'Vorher', detail: 'Material am Vorabend packen, früh anreisen, 10–15 min locker aufwärmen' },
        { label: 'Einteilung', detail: 'Das erste Drittel bewusst zurückhalten, dann Tempo halten' },
        { label: 'Danach', detail: 'Weitergehen, trinken, essen. Morgen ist nur aktive Erholung dran.' }];
  }
}
