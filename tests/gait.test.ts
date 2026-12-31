import { describe, expect, it } from 'vitest';
import { measure, METRICS, slowFits, SLOWS, untangle, type GaitResult, type PoseFrame, type Pt } from '../shared/gait.ts';
import { rate, rhythm, tips, total } from '../shared/stride.ts';

/** Gerechneter Läufer mit bekannten Werten: 180 cm groß, 168 Schritte, 240 ms Kontakt, 5° Vorlage, 8 cm Auf und Ab. */
export function runner({ fps = 120, seconds = 4, slow = 1, noise = 0, dir = 1, swap = false, contact = 0.24, slope = 0, heel = 3, cadence = 168 } = {}): PoseFrame[] {
  const px = 3; const cm = (v: number) => v * px; const T = 120 / cadence; const thigh = 44.1; const shin = 44.3; const torso = 51.8; const front = 24; const back = 42; const lean = (5 * Math.PI) / 180;
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647 - 0.5) * 2 * noise; };
  // Beim Abrollen steigt der Zehenpunkt um einige Zentimeter, bevor die Schuhspitze abhebt (an echten Aufnahmen abgelesen).
  const foot = (u: number) => { // u: Anteil am Doppelschritt, 0 = Aufsetzen
    const st = contact / T; if (u < st) { const q = u / st; const heel = q > 0.6 ? ((q - 0.6) / 0.4) ** 2 * 9 : 0; return { x: front - (front + back) * q, y: 8 + heel, toe: q < 0.2 ? 1 + 4 * (1 - q / 0.2) : q > 0.8 ? 1 + 4 * ((q - 0.8) / 0.2) ** 2 : 1, heel: 2 + heel }; }
    const q = (u - st) / (1 - st); const v = ((front + back) / st) * (1 - st); // Tempo am Boden als Randbedingung
    const h = (a: number, b: number, ma: number, mb: number) => (2 * q ** 3 - 3 * q ** 2 + 1) * a + (q ** 3 - 2 * q ** 2 + q) * ma + (-2 * q ** 3 + 3 * q ** 2) * b + (q ** 3 - q ** 2) * mb;
    const lift = Math.sin(Math.PI * q) * 34 * (1 - 0.45 * q); return { x: h(-back, front, -v * 0.6, -v * 0.6), y: h(17, 8, 0, 0) + lift, toe: h(5, 5, 0, 0) + lift, heel: h(11, 2, 0, 0) + lift };
  };
  return Array.from({ length: Math.round(seconds * fps) }, (_, i) => {
    const t = i / fps; const hipY = 87 + 4 * -Math.cos((4 * Math.PI * (t - contact / 2)) / T); const p: Pt[] = Array.from({ length: 33 }, () => [0, 0, 1] as Pt);
    const put = (j: number, x: number, y: number) => { p[j] = [600 + dir * cm(x) + rnd(), 700 - cm(y) - slope * cm(x) + rnd(), 0.9]; };
    const sh = [Math.sin(lean) * torso, hipY + Math.cos(lean) * torso];
    for (const s of [0, 1]) {
      const f = foot((((t / T + (s ? 0.5 : 0)) % 1) + 1) % 1); const d = Math.min(Math.hypot(f.x, hipY - f.y), thigh + shin - 0.01); const a = Math.atan2(f.x, hipY - f.y); const b = Math.acos((thigh ** 2 + d ** 2 - shin ** 2) / (2 * thigh * d));
      put(23 + s, 0, hipY); put(25 + s, Math.sin(a + b) * thigh, hipY - Math.cos(a + b) * thigh); put(27 + s, f.x, f.y); put(29 + s, f.x - 5, f.heel + heel); put(31 + s, f.x + 15, f.toe);
      put(11 + s, sh[0], sh[1]); put(13 + s, sh[0] - 12, sh[1] - 25); put(15 + s, sh[0] + 13, sh[1] - 25 - 0.1);
    }
    if (swap && i % 40 > 33) for (const j of [25, 27, 29, 31]) [p[j], p[j + 1]] = [p[j + 1], p[j]];
    return { t: t * slow, p };
  });
}
const opt = { heightCm: 180, slow: 1, speed: null };

describe('Laufstil', () => {
  it.each([['sauber', {}], ['verrauscht', { noise: 3 }], ['60 Bilder', { fps: 60, noise: 2 }], ['30 Bilder', { fps: 30, noise: 1 }], ['Zehen zuerst', { heel: 0 }], ['nach links', { dir: -1 }], ['Beine vertauscht', { swap: true, noise: 2 }], ['Kamera schief', { slope: 0.08, noise: 2 }]])('misst bekannte Werte: %s', (_, o) => {
    const { values: v, side } = measure(runner(o), opt); const bias = 'slope' in o ? 5 : 0;
    expect(v.cadence).toBeGreaterThanOrEqual(166); expect(v.cadence).toBeLessThanOrEqual(170);
    expect(Math.abs(v.contact! - 240), `Kontakt ${v.contact}`).toBeLessThan(25);
    expect(Math.abs(v.lean! - 5), `Vorlage ${v.lean}`).toBeLessThan(1);
    expect(Math.abs(v.bounce! - 8), `Auf und Ab ${v.bounce}`).toBeLessThan(1.2);
    expect(Math.abs(v.overstride! - 24), `Aufsatz ${v.overstride}`).toBeLessThan(4 + bias);
    if (!bias) { expect(Math.abs(v.kneeIn! - 36.5), `Knie ${v.kneeIn}`).toBeLessThan(4.5); expect(Math.abs(v.shank! + 1.5), `Schienbein ${v.shank}`).toBeLessThan(4); }
    expect(Math.abs(v.elbow! - 90)).toBeLessThan(30);
    expect(side).toBe('dir' in o ? 'left' : 'right');
  });
  it('erkennt längeren und kürzeren Bodenkontakt', () => {
    for (const contact of [0.2, 0.28]) expect(Math.abs(measure(runner({ contact, noise: 2 }), opt).values.contact! - contact * 1000)).toBeLessThan(28);
  });
  it('erkennt Zeitlupe an der Schrittfrequenz', () => {
    for (const slow of [1, 2, 4, 8]) for (const cadence of [150, 175, 200]) {
      // Dieselbe Reihenfolge wie in der App: von fein nach grob, die erste passende Stufe gilt.
      const look = (k: number) => slowFits(runner({ slow, cadence, seconds: (66 * k) / 30 / slow, fps: (30 * slow) / k }), k, null);
      expect(SLOWS.map(look).find(Boolean), `${slow}-fach bei ${cadence}`).toBe(slow);
    }
  });
  it('ordnet vertauschte Beine wieder zu', () => {
    const a = untangle(runner({ swap: true })); const b = runner(); expect(a.every((f, i) => Math.abs(f.p![27][0] - b[i].p![27][0]) < 1e-6)).toBe(true);
  });
  it('lehnt Videos ohne Laufen ab', () => {
    const still = runner({ fps: 60 }).map((f, _, all) => ({ t: f.t, p: all[0].p })); expect(() => measure(still, opt)).toThrow();
    expect(() => measure(runner().map((f) => ({ t: f.t, p: null })), opt)).toThrow(/nicht erkennbar/);
  });
});

describe('Bewertung', () => {
  const g = (values: Partial<GaitResult['values']>, more: Partial<GaitResult> = {}): GaitResult => ({ values: { cadence: 170, contact: 235, lean: 5, bounce: 7.5, overstride: 18, shank: 4, foot: 6, kneeIn: 18, kneeMid: 44, hip: 22, elbow: 90, ...values }, fps: 120, slow: 1, strides: 6, turn: 0.1, speed: null, ...more });
  it('gibt für Werte im Zielbereich volle Punkte und keine Tipps', () => { const r = rate(g({})); expect(total(r)).toBe(5); expect(tips(r)).toEqual([]); });
  it('nennt den größten Hebel zuerst und jede Übung nur einmal', () => {
    const t = tips(rate(g({ overstride: 34, shank: 17, lean: 10 }))); expect(t.map((x) => x.m)).toEqual(['overstride', 'lean']);
  });
  it('rät bei schnellem Takt nicht zu noch mehr Schritten', () => { for (const x of tips(rate(g({ cadence: 195, overstride: 34, bounce: 12 })))) expect(x.tip!.drill).not.toMatch(/5 % mehr/); });
  it('hat zu jeder Seite mit Abzug einen Tipp', () => { for (const m of METRICS) for (const v of [-300, 900]) for (const x of rate(g({ [m]: v }))) if (x.score < 4.5) expect(x.tip, `${m} ${v}`).toBeTruthy(); });
  it('rechnet die größte Kraft wie im Laborbericht', () => { expect(rhythm(g({ cadence: 167, contact: 238 }))!.force).toBeCloseTo(2.37, 1); });
  it('lässt die Bodenzeit bei wenigen Bildern aus der Note', () => { expect(rate(g({}, { fps: 30 })).some((x) => x.m === 'contact')).toBe(false); });
});
