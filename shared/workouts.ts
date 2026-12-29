import type { Level, Phase, RaceType, Slot, Step } from './types.ts';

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

const REPS: Record<Level, number> = { einstieg: 0.75, fortgeschritten: 1, erfahren: 1.3 };

/** Name der lockeren Fassung einer Tempoeinheit */
export const softTitle = (slot: Slot) => (slot === 'runq' ? 'Lockerer Lauf' : 'Lockeres Rollen');

export function buildSteps(c: Ctx): Step[] {
  const hard = c.step > 0;
  const s = Math.max(1, c.step);
  switch (c.slot) {
    case 'recovery':
      return [
        { label: '20 min', detail: `Sehr locker rollen oder spazieren, ${pulse(c, 50, 65)}` },
        { label: '10 min', detail: 'Mobilität: Hüftbeuger, Waden, Brustwirbelsäule' },
      ];
    case 'longrun':
      return [
        { label: `${c.minutes - (hard && c.phase === 'wettkampf' ? 5 * s + 5 : 5)} min`, detail: `Gleichmäßig und ruhig, ${pulse(c, 65, 75)}. Du kannst dich noch unterhalten.` },
        ...(hard && c.phase === 'wettkampf' ? [{ label: `${5 * s} min`, detail: `Endbeschleunigung im geplanten Renntempo, ${pulse(c, 80, 86)}` }] : []),
        { label: '5 min', detail: 'Austraben und gehen' },
      ];
    case 'longride': {
      const tempo = hard && c.phase !== 'grundlage';
      const block = Math.min(20, Math.max(8, Math.round(c.minutes / 12)));
      return [
        { label: '15 min', detail: `Einrollen, ${watts(c, 50, 60)}` },
        { label: `${c.minutes - 25} min`, detail: `Grundlage, ${watts(c, 60, 72)}${tempo ? `, darin ${s + 1} × ${block} min bei ${watts(c, 78, 85)}` : ''}` },
        { label: '10 min', detail: 'Ausrollen' },
      ];
    }
    case 'brick':
      return [{ label: `${c.minutes} min`, detail: 'Direkt vom Rad in die Laufschuhe. Die ersten 5 min bewusst kurz und schnell treten, dann Renntempo finden.' }];
    case 'bikeq': {
      if (c.phase === 'rennwoche') return [
        { label: '30 min', detail: `Locker, ${watts(c, 55, 68)}` },
        { label: '5 × 1 min', detail: `Renntempo, dazwischen 1 min locker` },
        { label: '5 min', detail: 'Ausrollen' }];
      if (!hard) return [{ label: `${c.minutes} min`, detail: `Locker rollen, ${watts(c, 55, 68)}, hohe Trittfrequenz` }];
      const main = c.minutes - 20;
      const reps = Math.max(2, Math.min(s + 2, Math.floor(main / 7)));
      const on = Math.max(4, Math.floor(main / reps) - 3);
      const zone = c.phase === 'grundlage' ? watts(c, 80, 88) : c.phase === 'wettkampf' ? watts(c, 95, 102) : watts(c, 90, 97);
      return [
        { label: '12 min', detail: `Einfahren, ${watts(c, 50, 70)}` },
        { label: `${reps} × ${on} min`, detail: `${zone}, dazwischen 3 min locker. Gut auf Zwift zu fahren.` },
        { label: '8 min', detail: 'Ausfahren' },
      ];
    }
    case 'runq': {
      if (c.phase === 'rennwoche') return [
        { label: '20 min', detail: 'Locker einlaufen' }, { label: '4 × 1 min', detail: 'Renntempo, dazwischen 1 min traben' }, { label: '7 min', detail: 'Auslaufen' }];
      if (!hard) return [{ label: `${c.minutes} min`, detail: `Locker, ${pulse(c, 65, 75)}` }];
      if (c.phase === 'grundlage') return [
        { label: `${c.minutes - 12} min`, detail: `Locker, ${pulse(c, 65, 76)}` },
        { label: `${s + 3} × 20 s`, detail: 'Steigerungen, dazwischen 1 min traben' },
        { label: '5 min', detail: 'Auslaufen' }];
      const main = c.minutes - 18;
      const on = c.phase === 'wettkampf' ? 4 : 3;
      const reps = Math.max(2, Math.min(s + 3, Math.floor(main / (on + 1.5))));
      return [
        { label: '10 min', detail: 'Einlaufen, zum Schluss 3 kurze Steigerungen' },
        { label: `${reps} × ${on} min`, detail: `Zügig, ${pulse(c, 85, 92)}, dazwischen 90 s traben` },
        { label: '8 min', detail: 'Auslaufen' }];
    }
    case 'easyrun':
      return [{ label: `${c.minutes} min`, detail: `Ganz locker, ${pulse(c, 62, 73)}` }];
    case 'opener':
      return [{ label: '15 min', detail: 'Locker laufen, 3 × 20 s Renntempo' }, { label: '5 min', detail: 'Mobilität, dann Beine hoch' }];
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
