/** Laufstil aus Gelenkpunkten eines Seitenvideos. Reine Rechnung, ohne Browser. */

/** x, y in Bildpunkten (y nach unten), dazu Sichtbarkeit 0 bis 1. Reihenfolge wie MediaPipe Pose (33 Punkte). */
export type Pt = [number, number, number];
export interface PoseFrame { t: number; p: Pt[] | null }

export const METRICS = ['cadence', 'contact', 'lean', 'bounce', 'overstride', 'shank', 'foot', 'kneeIn', 'kneeMid', 'hip', 'elbow'] as const;
export type Metric = (typeof METRICS)[number];
export type Moment = 'land' | 'mid' | 'push';
export const MOMENTS: Moment[] = ['land', 'mid', 'push'];

export interface GaitResult {
  values: Record<Metric, number | null>;
  /** Echte Bilder pro Sekunde nach Abzug der Zeitlupe */
  fps: number; slow: number; strides: number;
  /** Schulterbreite zu Rumpflänge. 0 wäre genau von der Seite. */
  turn: number;
  speed: number | null;
}
export interface Gait extends GaitResult {
  id: string; date: string;
  /** Punkte der sichtbaren Seite je Standbild, 0 bis 1: Ohr, Schulter, Ellenbogen, Hand, Hüfte, Knie, Knöchel, Ferse, Zehen */
  joints: Record<Moment, [number, number][]>;
}
export class GaitError extends Error {}
/** Ab diesem Verhältnis steht die Kamera zu schräg für Winkel. */
export const MAX_TURN = 0.45;
/** Darunter ist die Kontaktzeit nur grob. */
export const MIN_FPS = 50;

const DEG = 180 / Math.PI;
export const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : NaN; };
const mean = (a: number[]) => a.reduce((t, x) => t + x, 0) / a.length;

/** Lücken füllen, Ausreißer glätten, ohne die Kurve zeitlich zu verschieben. */
function smooth(v: number[], sigma: number): number[] {
  // Nur echte Sprünge ersetzen. Ein Median über alles würde bei 30 Bildern pro Sekunde auch das Aufsetzen verwischen.
  const off = v.map((x, i) => (i && i < v.length - 1 ? Math.abs(x - (v[i - 1] + v[i + 1]) / 2) : 0)); const limit = median(off) * 5;
  const m = v.map((x, i) => (off[i] > limit && i && i < v.length - 1 ? median([v[i - 1], x, v[i + 1]]) : x));
  if (sigma < 0.3) return m;
  const r = Math.ceil(sigma * 3);
  return m.map((_, i) => { let s = 0; let w = 0; for (let k = -r; k <= r; k++) { const x = m[i + k]; if (x === undefined) continue; const g = Math.exp(-(k * k) / (2 * sigma * sigma)); s += g * x; w += g; } return s / w; });
}

/** Dauer eines Doppelschritts in Bildern, aus der Wiederkehr mehrerer Bewegungen zugleich. */
export function period(signals: number[][], lo: number, hi: number): number | null {
  const n = signals[0].length; const top = Math.min(Math.floor(hi), Math.floor(n * 0.7)); const zero = signals.map((v) => { const m = mean(v); return v.map((a) => a - m); });
  const r = (x: number[], k: number) => { let s = 0; let a = 0; let b = 0; for (let i = 0; i + k < n; i++) { s += x[i] * x[i + k]; a += x[i] ** 2; b += x[i + k] ** 2; } return s / (Math.sqrt(a * b) || 1); };
  const c = Array.from({ length: top + 2 }, (_, k) => mean(zero.map((x) => r(x, k))));
  const peaks: number[] = []; for (let k = Math.max(2, Math.ceil(lo)); k <= top; k++) if (c[k] > c[k - 1] && c[k] >= c[k + 1]) peaks.push(k);
  const best = Math.max(0, ...peaks.map((k) => c[k])); if (best < 0.4) return null;
  // Auch zwei Doppelschritte ähneln sich. Gemeint ist die kürzeste gute Wiederholung.
  const at = peaks.find((k) => c[k] >= best * 0.85)!; const d = c[at - 1] - 2 * c[at] + c[at + 1];
  return at + (d ? (0.5 * (c[at - 1] - c[at + 1])) / d : 0);
}

const fill = (frames: PoseFrame[], j: number, k: 0 | 1 | 2): number[] => {
  const out: number[] = []; const has = frames.map((f, i) => (f.p ? i : -1)).filter((i) => i >= 0);
  let n = 0;
  for (let i = 0; i < frames.length; i++) {
    while (n < has.length - 1 && has[n + 1] <= i) n++;
    const a = has[n]; const b = has[Math.min(n + 1, has.length - 1)]; const va = frames[a].p![j][k]; const vb = frames[b].p![j][k];
    out.push(i <= a || a === b ? va : i >= b ? vb : va + ((vb - va) * (i - a)) / (b - a));
  }
  return out;
};

/**
 * Von der Seite verwechselt die Erkennung beim Überkreuzen gern linkes und rechtes Bein.
 * Gesucht wird die Zuordnung mit den kürzesten Wegen von Bild zu Bild. Sonst gilt, was das Modell sagt.
 */
export function untangle(frames: PoseFrame[]): PoseFrame[] {
  const idx = frames.map((f, i) => (f.p ? i : -1)).filter((i) => i >= 0); if (idx.length < 2) return frames;
  const pairs = [[25, 26], [27, 28], [29, 30], [31, 32]]; const leg = median(idx.map((i) => { const p = frames[i].p!; return Math.hypot(p[23][0] - p[27][0], p[23][1] - p[27][1]); }));
  const go = (a: Pt[], b: Pt[], swap: boolean) => pairs.reduce((t, [l, r]) => { const [x, y] = swap ? [r, l] : [l, r]; return t + Math.hypot(a[l][0] - b[x][0], a[l][1] - b[x][1]) + Math.hypot(a[r][0] - b[y][0], a[r][1] - b[y][1]); }, 0);
  let cost = [0, leg * 0.1]; const back: [number, number][] = [[0, 0]];
  for (let n = 1; n < idx.length; n++) {
    const a = frames[idx[n - 1]].p!; const b = frames[idx[n]].p!; const same = go(a, b, false); const flip = go(a, b, true);
    back.push([cost[0] + same <= cost[1] + flip ? 0 : 1, cost[1] + same < cost[0] + flip ? 1 : 0]);
    cost = [Math.min(cost[0] + same, cost[1] + flip), Math.min(cost[1] + same, cost[0] + flip) + leg * 0.03];
  }
  const swap = new Set<number>(); let state = cost[0] <= cost[1] ? 0 : 1;
  for (let n = idx.length - 1; n >= 0; n--) { if (state) swap.add(idx[n]); state = back[n][state]; }
  return frames.map((f, i) => { if (!swap.has(i)) return f; const p = [...f.p!]; for (const [l, r] of pairs) [p[l], p[r]] = [p[r], p[l]]; return { t: f.t, p }; });
}

/** Längster Abschnitt, in dem dieselbe Person durchgehend zu sehen ist. Kurze Aussetzer bis 0,1 s zählen nicht. */
export function longest(frames: PoseFrame[]): [number, number] {
  let best: [number, number] = [0, 0]; let from = -1; let last = -1; const dt = frames.length > 1 ? (frames.at(-1)!.t - frames[0].t) / (frames.length - 1) : 1; const pause = Math.max(2, 0.1 / dt);
  const hip = (p: Pt[]) => [(p[23][0] + p[24][0]) / 2, (p[23][1] + p[24][1]) / 2]; const body = (p: Pt[]) => Math.hypot(p[11][0] - p[23][0], p[11][1] - p[23][1]) + Math.hypot(p[23][0] - p[27][0], p[23][1] - p[27][1]);
  frames.forEach((f, i) => {
    if (!f.p) return; const q = last >= 0 ? frames[last].p! : null; const [x, y] = hip(f.p);
    if (!q || i - last > pause + 1 || Math.hypot(x - hip(q)[0], y - hip(q)[1]) > body(q) * 0.35 * Math.max(1, i - last)) from = i;
    last = i; if (i + 1 - from > best[1] - best[0]) best = [from, i + 1];
  });
  return best;
}

/** Schrittfrequenz, wie sie im Video zu sehen ist, noch ohne Zeitlupe herauszurechnen. */
export function seenCadence(all: PoseFrame[]): number | null {
  const frames = all.slice(...longest(all)); if (frames.length < 12) return null;
  const f = untangle(frames); const dt = (f.at(-1)!.t - f[0].t) / (f.length - 1); const gap = (k: 0 | 1) => { const r = fill(f, 28, k); return smooth(fill(f, 27, k).map((x, i) => x - r[i]), 0.5); };
  const p = period([gap(0), gap(1)], 0.45 / dt, 1e9);
  return p ? 120 / (p * dt) : null;
}
/**
 * Passt das Gesehene zu einer k-fachen Zeitlupe? Die Bilder müssen dafür im Abstand k/30 s aufgenommen sein.
 * Gröbere Abstände zählen schnelle Schritte leicht nur halb, darum gilt jede Stufe nur für ihre eigene Dehnung.
 */
export function slowFits(frames: PoseFrame[], k: number, cadence: number | null): number | null {
  const seen = seenCadence(frames); if (!seen) return null;
  if (!cadence) return seen * k > 135 && seen * k < 235 ? k : null;
  const slow = cadence / seen; return slow / k > 0.7 && slow / k < 1.42 ? (Math.abs(slow - 1) < 0.12 ? 1 : slow) : null;
}
export const SLOWS = [1, 2, 4, 8];

export interface Measured extends GaitResult { side: 'left' | 'right'; dir: 1 | -1; at: Record<Moment, number>; /** Punkte der drei Momente mit richtig zugeordneten Beinen */ points: Record<Moment, Pt[]> }

export function measure(input: PoseFrame[], opt: { heightCm: number | null; slow: number; speed: number | null }): Measured {
  const [start, end] = longest(input); const frames = untangle(input.slice(start, end));
  if (frames.length < 20) throw new GaitError('Im Video ist die laufende Person zu oft nicht erkennbar. Der ganze Körper muss von Kopf bis Fuß im Bild sein.');
  const n = frames.length; const dt = (frames[n - 1].t - frames[0].t) / (n - 1); const fps = 1 / dt;
  const sig = 0.011 * fps; const raw = (j: number, k: 0 | 1 | 2) => fill(frames, j, k);
  const X = Array.from({ length: 33 }, (_, j) => smooth(raw(j, 0), sig)); const Y = Array.from({ length: 33 }, (_, j) => smooth(raw(j, 1), sig));

  const dir = (median(X[31].map((x, i) => x - X[29][i] + X[32][i] - X[30][i])) >= 0 ? 1 : -1) as 1 | -1;
  // Wer nach rechts läuft, zeigt der Kamera die rechte Seite.
  const near = dir === 1 ? 1 : 0; const J = (left: number, s = near) => left + s;
  const all = (f: (i: number) => number) => Array.from({ length: n }, (_, i) => f(i));
  const hx = all((i) => (X[23][i] + X[24][i]) / 2); const hy = all((i) => (Y[23][i] + Y[24][i]) / 2);
  const sx = all((i) => (X[11][i] + X[12][i]) / 2); const sy = all((i) => (Y[11][i] + Y[12][i]) / 2);
  const seg = (a: number, b: number) => median(all((i) => Math.hypot(X[a][i] - X[b][i], Y[a][i] - Y[b][i])));
  const torso = median(all((i) => Math.hypot(sx[i] - hx[i], sy[i] - hy[i]))); const thigh = seg(J(23), J(25)); const shin = seg(J(25), J(27)); const leg = thigh + shin;
  // Schulter bis Knöchel macht rund 78 % der Körpergröße aus (Winter, Körpersegmente).
  const cm = ((opt.heightCm ?? 175) * 0.779) / (torso + leg);

  const swingX = (s: number) => all((i) => dir * (X[27 + s][i] - hx[i]));
  const T = period([all((i) => X[27][i] - X[28][i]), all((i) => Y[27][i] - Y[28][i])], 0.48 * fps, 1.15 * fps);
  if (!T || n < T * 1.6) throw new GaitError('In diesem Ausschnitt sind keine gleichmäßigen Laufschritte zu erkennen. Nimm ein Video, in dem du mindestens drei Sekunden am Stück läufst.');

  /** Bodenkontakte einer Seite als Bildnummern mit Nachkommastellen */
  const contacts = (s: number) => {
    const w = Math.round(T / 2); const ax = swingX(s);
    const level = (v: number[]) => all((i) => { const a = v.slice(Math.max(0, i - w), i + w + 1).sort((x, y) => y - x); return a[Math.floor(a.length * 0.06)]; });
    const lift = (low: number[]) => { const g = level(low); return all((i) => (g[i] - low[i]) / leg); };
    // Der Fersenpunkt liegt höher am Schuh als der Zehenpunkt. Gemeinsam gemessen käme ein Fersenaufsatz zu spät.
    const heel = lift(Y[29 + s]); const toe = lift(Y[31 + s]); const h = all((i) => Math.min(heel[i], toe[i]));
    const thr = 0.045; const out: { on: number; off: number }[] = [];
    const down = h.map((v) => v <= thr);
    // Kein Fuß hebt ab und landet binnen 0,16 s wieder: kurze Lücken sind Erkennungsfehler durch das andere Bein.
    for (let i = 1, last = -1; i < n; i++) if (down[i]) { if (last >= 0 && i - last > 1 && i - last <= 0.16 * fps && Math.abs(ax[i] - ax[last]) < leg * 0.5) down.fill(true, last, i); last = i; }
    for (let a = 0; a < n; a++) {
      if (!down[a]) continue; let b = a; while (b < n - 1 && down[b + 1]) b++;
      let start = a; a = b;
      // Solange der Fuß noch nach vorn schwingt, steht er nicht, auch wenn die Zehen den Boden streifen.
      while (start < b && ax[start + 1] > ax[start]) start++;
      // Ein echter Kontakt beginnt vor der Hüfte und endet dahinter.
      if (!(ax[start] > -leg * 0.05 && ax[b] < -leg * 0.05)) continue;
      if (start < 2 || b > n - 3) continue;
      // Der Fuß ist an der Schwelle noch knapp in der Luft: mit seinem Tempo bis zum Boden weiterrechnen, höchstens 25 ms.
      let on = start; const o = start - 1;
      if (h[o] > thr) { let far = o; while (h[far] < thr * 2 && far > 0 && start - far < 0.06 * fps) far--; on = o + (h[o] - thr) / (h[o] - h[start]) + Math.min((thr * 0.7 * (start - far)) / Math.max(h[far] - h[start], 1e-6), 0.025 * fps); }
      // Am Boden wandert der Fuß so schnell nach hinten wie der Boden. Beim Heranschweben ist er noch langsamer.
      // Das gilt auch, wenn die Kamera mitläuft und wackelt.
      const back = (i: number) => ax[i] - ax[i + 1]; const len = b - start; const full = median(Array.from({ length: Math.max(1, Math.round(len * 0.5)) }, (_, k) => back(start + Math.round(len * 0.3) + k)));
      let k = start; while (k < b && back(k) < full * 0.5) k++;
      const before = k > 0 ? back(k - 1) : full; if (k > start || before < full * 0.5) on = Math.max(on, k - 0.5 + (full * 0.5 - before) / (back(k) - before || 1));
      // Beim Abrollen steigt der Zehenpunkt schon, während die Schuhspitze noch steht.
      let end = b; while (end < n - 2 && toe[end + 1] <= 0.075) end++; const off = end + Math.min(1, Math.max(0, (0.075 - toe[end]) / (toe[end + 1] - toe[end] || 1)));
      if (off - on > T * 0.1 && off - on < T * 0.75) out.push({ on, off });
    }
    return out;
  };
  const mine = contacts(near); const both = [...mine, ...contacts(1 - near)];
  if (!mine.length) throw new GaitError('Die Füße sind nicht sicher zu erkennen. Achte auf gutes Licht und darauf, dass nichts vor den Füßen steht.');

  const at = (v: number[], x: number) => { const i = Math.floor(x); const f = x - i; return v[i] * (1 - f) + (v[Math.min(i + 1, n - 1)] ?? v[i]) * f; };
  const tilt = (ax: number[], ay: number[], bx: number[], by: number[], i: number) => Math.atan2(dir * (at(bx, i) - at(ax, i)), at(by, i) - at(ay, i)) * DEG;
  const angle = (a: number, b: number, c: number, i: number) => { const p = (j: number) => [at(X[j], i), at(Y[j], i)]; const [pa, pb, pc] = [p(a), p(b), p(c)]; const u = [pa[0] - pb[0], pa[1] - pb[1]]; const v = [pc[0] - pb[0], pc[1] - pb[1]]; return Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / (Math.hypot(...u) * Math.hypot(...v) || 1)))) * DEG; };
  const knee = (i: number) => 180 - angle(J(23), J(25), J(27), i);
  const sole = (i: number) => Math.atan2(at(Y[J(29)], i) - at(Y[J(31)], i), dir * (at(X[J(31)], i) - at(X[J(29)], i))) * DEG;
  // Stärkste Beugung im Stand, ohne einzelne Ausreißer
  const flex = mine.map((c) => { const l = Math.ceil(c.on + (c.off - c.on) * 0.2); const e = Math.max(l, Math.floor(c.on + (c.off - c.on) * 0.7)); const r = Array.from({ length: e - l + 1 }, (_, i) => l + i).sort((p, q) => knee(p) - knee(q)); return r[Math.floor((r.length - 1) * 0.8)]; });
  // Flach stehender Fuß als Nullpunkt: gleicht Schuhform, Steigung und schiefe Kamera aus.
  const flat = mine.map((c) => median(Array.from({ length: 5 }, (_, k) => sole(c.on + (c.off - c.on) * (0.35 + k * 0.06)))));
  // Schwanken die Bodenzeiten stark, waren die Füße nicht sauber zu sehen.
  const times = both.map((c) => (c.off - c.on) * dt); const mid = median(times); const steady = times.length >= 3 && median(times.map((x) => Math.abs(x - mid))) < mid * 0.15;
  // Beim Gehen steht immer ein Fuß am Boden.
  if (steady && mid > (T * dt) / 2 + 0.02) throw new GaitError('Das sieht nach Gehen aus. Für die Analyse musst du laufen. Falls du läufst, stell die Zeitlupe von Hand ein.');
  const w = Math.round(T); const bounce: number[] = [];
  for (let i = 0; i + w < n; i += Math.max(1, Math.round(T / 4))) {
    // Je Doppelschritt: Gerade abziehen, damit Drift durch Kameraschwenk nicht mitzählt
    const y = all((k) => (hy[k] + sy[k]) / 2).slice(i, i + w + 1); const d = (y[w] - y[0]) / w; const z = y.map((v, k) => v - d * k); const h = w >> 1;
    const span = (a: number[]) => Math.max(...a) - Math.min(...a); bounce.push((span(z.slice(0, h + 1)) + span(z.slice(h))) / 2);
  }
  const strides = Math.floor(n / T); const turn = median(all((i) => Math.abs(X[11][i] - X[12][i]))) / torso;
  // Aus schräger Sicht sind Winkel und Abstände nach vorn verzerrt. Dann lieber kein Wert als ein falscher.
  const side = (v: number | null) => (turn > MAX_TURN ? null : v);
  const ok = (v: number, d = 1) => (Number.isFinite(v) ? Math.round(v * 10 ** d) / 10 ** d : null);
  const whole = (v: number[]) => mean(v.slice(0, Math.round(strides * T)));
  // Der Drehpunkt für das Standbild: ein Kontakt möglichst in der Mitte des Ausschnitts
  const k = mine.reduce((b, c, i) => (Math.abs(c.on - n / 2) < Math.abs(mine[b].on - n / 2) ? i : b), 0);
  const held = { land: Math.round(mine[k].on), mid: flex[k], push: Math.round(mine[k].off) }; const put = (i: number): Pt[] => X.map((x, j) => [x[i], Y[j][i], frames[i].p?.[j][2] ?? 0]);
  return {
    values: {
      cadence: ok(120 / (T * dt), 0),
      contact: steady ? side(ok(median(times) * 1000, 0)) : null,
      lean: side(ok(whole(all((i) => Math.atan2(dir * (sx[i] - hx[i]), hy[i] - sy[i]) * DEG)))),
      bounce: ok(median(bounce) * cm),
      overstride: side(ok(median(mine.map((c) => dir * (at(X[J(27)], c.on) - at(hx, c.on)))) * cm)),
      shank: side(ok(median(mine.map((c) => tilt(X[J(25)], Y[J(25)], X[J(27)], Y[J(27)], c.on))))),
      foot: side(ok(median(mine.map((c, i) => sole(c.on) - flat[i])))),
      kneeIn: side(ok(median(mine.map((c) => knee(c.on))))),
      kneeMid: side(ok(median(flex.map(knee)))),
      hip: side(ok(median(mine.map((c) => -tilt(X[J(23)], Y[J(23)], X[J(25)], Y[J(25)], c.off))))),
      elbow: side(ok(median(all((i) => angle(J(11), J(13), J(15), i))), 0)),
    },
    fps: Math.round(fps), slow: opt.slow, strides, speed: opt.speed,
    turn: ok(turn, 2) ?? 0,
    side: near ? 'right' : 'left', dir, at: { land: start + held.land, mid: start + held.mid, push: start + held.push }, points: { land: put(held.land), mid: put(held.mid), push: put(held.push) },
  };
}
