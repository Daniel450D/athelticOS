// Körperhaltungen als Gelenkpunkte. y zeigt nach oben, der Boden liegt bei 0.
// Ellenbogen und Knie werden aus festen Gliederlängen berechnet, damit die Proportionen immer stimmen.
export type P = readonly [number, number];
export const LEN = { torso: 50, upper: 27, fore: 25, thigh: 41, shin: 40 };
export type Part = 'arms' | 'legs' | 'thighs' | 'shins' | 'torso';

/** Ziel der Hand oder des Knöchels, dazu die Beugerichtung oder das feste Gelenk */
export interface Limb { to: P; bend?: 1 | -1; joint?: P; toe?: P }
export interface Pose { sh: P; hip: P; head: P; near: { arm: Limb; leg: Limb }; far: { arm: Limb; leg: Limb }; front?: boolean; wide?: [number, number] }
export type Prop = { box: [number, number, number, number]; faint?: boolean };
export interface Frame { label: string; pose: Pose; wrong?: boolean }
export interface Drawing { frames: [Frame, Frame]; props?: Prop[]; hot: Part[] }

const add = (a: P, d: P, k = 1): P => [a[0] + d[0] * k, a[1] + d[1] * k];
const sub = (a: P, b: P): P => [a[0] - b[0], a[1] - b[1]];
const unit = (v: P): P => { const n = Math.hypot(...v) || 1; return [v[0] / n, v[1] / n]; };
export const dist = (a: P, b: P) => Math.hypot(...sub(a, b));

/** Zwischengelenk für zwei feste Längen. bend = 1 liegt links der Richtung von Anfang zu Ziel. */
export function joint(a: P, b: P, l1: number, l2: number, bend: 1 | -1): P {
  const d = Math.min(dist(a, b), l1 + l2 - 0.01); const u = unit(sub(b, a));
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d); const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  return [a[0] + u[0] * x - u[1] * h * bend, a[1] + u[1] * x + u[0] * h * bend];
}

/** Schulter- und Hüftpunkte. Von vorn gesehen liegen die Seiten nebeneinander. */
export function roots(p: Pose) {
  if (!p.front) return { ns: p.sh, fs: p.sh, nh: p.hip, fh: p.hip };
  const u = unit(sub(p.sh, p.hip)); const n: P = [u[1], -u[0]]; const [s, h] = p.wide ?? [14, 7];
  return { ns: add(p.sh, n, s), fs: add(p.sh, n, -s), nh: add(p.hip, n, h), fh: add(p.hip, n, -h) };
}

const up = (hip: P, lean = 0): P => add(hip, [Math.sin(lean), Math.cos(lean)], LEN.torso);
const headOn = (sh: P, dir: P): P => add(sh, unit(dir), 21);

/** Gestreckter Körper von den Knöcheln bis zur Schulter in einer Linie */
function straight(ankle: P, angle: number) {
  const u: P = [Math.cos(angle), Math.sin(angle)];
  return { hip: add(ankle, u, 81), sh: add(ankle, u, 131), u };
}
const board = (ankle: P, angle: number, toe: P, arm: Limb, tilt = 0): Pose => {
  const { hip, sh, u } = straight(ankle, angle); const leg: Limb = { to: ankle, bend: 1, toe };
  return { hip, sh, head: headOn(sh, [u[0], u[1] + tilt]), near: { arm, leg }, far: { arm, leg } };
};
const rise = (y: number, ankleY: number) => Math.asin((y - ankleY) / 131);

/** Stand von vorn */
const standing = (hipX: number, feet: number, hands: P, bend: 1 | -1): Pose => {
  const hipY = 5 + Math.sqrt(80.9 ** 2 - (Math.abs(hipX) + feet - 7) ** 2);
  const hip: P = [hipX, hipY]; const sh: P = [hipX * 0.35, hipY + 49.8];
  return { front: true, hip, sh, head: [sh[0], sh[1] + 23], near: { arm: { to: hands, bend }, leg: { to: [feet, 5], bend: 1, toe: [feet + 5, 2] } }, far: { arm: { to: [-hands[0], hands[1]], bend: -bend as 1 | -1 }, leg: { to: [-feet, 5], bend: -1, toe: [-feet - 5, 2] } } };
};
const onHips = (hipX: number): Pose => {
  const p = standing(hipX, 14, [0, 0], 1); return { ...p, near: { ...p.near, arm: { to: [hipX + 15, 90], bend: 1 } }, far: { ...p.far, arm: { to: [hipX - 15, 90], bend: -1 } } };
};

const pull = (y: number): Pose => ({
  front: true, sh: [0, y], hip: [0, y - 50], head: [0, y + 22],
  near: { arm: { to: [27, 215], bend: -1 }, leg: { to: [6, y - 130.7], bend: 1, toe: [8, y - 143] } }, far: { arm: { to: [-27, 215], bend: 1 }, leg: { to: [-6, y - 130.7], bend: -1, toe: [-8, y - 143] } },
});
const dip = (sh: P, lean: number): Pose => {
  const hip = add(sh, [Math.sin(lean), Math.cos(lean)], -50); const leg: Limb = { to: add(hip, [-34, -54]), bend: 1, toe: add(hip, [-45, -60]) }; const arm: Limb = { to: [100, 109], bend: -1 };
  return { sh, hip, head: headOn(sh, [0.25, 1]), near: { arm, leg }, far: { arm, leg } };
};
const split = (hip: P, lean: number): Pose => {
  const sh = up(hip, lean); const arm: Limb = { to: add(hip, [7, 9]), bend: -1 };
  return { hip, sh, head: headOn(sh, [0.12 + lean / 2, 1]), near: { arm, leg: { to: [100, 5], bend: 1, toe: [113, 3] } }, far: { arm, leg: { to: [31, 46], bend: 1, toe: [19, 44] } } };
};
const pistol = (hip: P, lean: number, free: P): Pose => {
  const sh = up(hip, lean); const arm: Limb = { to: add(sh, [51.8, 2]), bend: -1 };
  return { hip, sh, head: headOn(sh, [0.25 + lean / 3, 1]), near: { arm, leg: { to: [80, 5], bend: 1, toe: [93, 3] } }, far: { arm, leg: { to: free, bend: 1, toe: add(free, [4, 12]) } } };
};
const calf = (ankle: P): Pose => {
  const hip = add(ankle, [3, 80.8]); const sh = up(hip, 0.03); const wall: Limb = { to: [136, 134], bend: -1 };
  return { hip, sh, head: headOn(sh, [0.08, 1]), near: { arm: wall, leg: { to: ankle, bend: 1, toe: [100, 23] } }, far: { arm: wall, leg: { to: add(hip, [-28, -56]), bend: 1, toe: add(hip, [-36, -66]) } } };
};
const hollow = (legs: number, chest: number): Pose => {
  const hip: P = [81, 9]; const sh = add(hip, [Math.cos(chest), Math.sin(chest)], 50); const a = chest * 1.5;
  const ankle = add(hip, [-Math.cos(legs), Math.sin(legs)], 80.8); const leg: Limb = { to: ankle, bend: -1, toe: add(ankle, [-12, legs * 12 + 1]) };
  const arm: Limb = { to: add(sh, [Math.cos(a), Math.sin(a)], 51.8), bend: 1 };
  return { hip, sh, head: add(sh, [Math.cos(a), Math.sin(a) + 0.12], 20), near: { arm, leg }, far: { arm, leg } };
};
const plank = (hip: P): Pose => {
  const sh = add(hip, unit(sub([137.8, 32], hip)), 50); const arm: Limb = { joint: [sh[0], 5], to: [sh[0] + 25, 5] }; const leg: Limb = { to: [8, 13], bend: 1, toe: [11, 2] };
  return { hip, sh, head: headOn(sh, [1, 0.12]), near: { arm, leg }, far: { arm, leg } };
};
const side = (hip: P, foot: number): Pose => ({
  front: true, wide: [12, 6], hip, sh: [134.5, 43], head: headOn([134.5, 43], [1, 0.3]),
  near: { arm: { joint: [138, 5], to: [150, 4] }, leg: { to: [foot, 6], bend: -1, toe: [foot - 4, 14] } }, far: { arm: { to: add(hip, [3, 11]), bend: -1 }, leg: { to: [foot - 2.6, 15], bend: -1, toe: [foot - 5, 24] } },
});
const bridge = (hip: P, free: P): Pose => {
  const arm: Limb = { to: [78.4, 5], bend: 1 };
  return { hip, sh: [130, 9], head: [151, 11], near: { arm, leg: { to: [46.4, 5], bend: -1, toe: [34, 3] } }, far: { arm, leg: { to: free, bend: -1, toe: add(free, [3, 12]) } } };
};
const dog = (reach: boolean): Pose => {
  const hip: P = [60, 45]; const sh: P = [108.8, 56]; const down: Limb = { to: [109, 4.2], bend: 1 }; const kneel: Limb = { joint: [60, 5], to: [21, 5], toe: [9, 3] };
  return { hip, sh, head: headOn(sh, [1, 0.12]), near: { arm: reach ? { to: [160.3, 62], bend: 1 } : down, leg: kneel }, far: { arm: down, leg: reach ? { to: [-20.6, 51], bend: 1, toe: [-24, 39] } : kneel } };
};
const balance = (wall: boolean): Pose => {
  const hip: P = [81, 85.3]; const sh = up(hip, 0.02);
  return { hip, sh, head: headOn(sh, [0.08, 1]), near: { arm: wall ? { to: [124, 118], bend: -1 } : { to: [89, 85], bend: -1 }, leg: { to: [80, 5], bend: 1, toe: [93, 3] } }, far: { arm: { to: [88, 86], bend: -1 }, leg: { to: [112, 60], bend: 1, toe: [124, 55] } } };
};

const START = 'Start'; const END = 'Ende';
const pushUp: Limb = { to: [130, 5], bend: -1 }; const edge: Limb = { to: [132, 50], bend: -1 }; const row: Limb = { to: [110, 74], bend: 1 };
const table: Prop[] = [{ box: [-6, 74, 118, 5] }, { box: [2, 0, 4, 74], faint: true }, { box: [98, 0, 4, 74], faint: true }];

export const DRAW: Record<string, Drawing> = {
  armkreisen: { hot: ['arms'], frames: [{ label: 'Arme zur Seite', pose: standing(0, 8, [65.5, 134], 1) }, { label: 'Arme nach oben', pose: standing(0, 8, [20, 186.5], 1) }] },
  hueftkreisen: { hot: ['torso'], frames: [{ label: 'Becken zur einen Seite', pose: onHips(-12) }, { label: 'Zur anderen Seite', pose: onHips(12) }] },
  hampelmann: { hot: ['arms', 'legs'], frames: [{ label: START, pose: standing(0, 5, [21, 85], 1) }, { label: 'Grätsche', pose: standing(0, 33, [29, 180], 1) }] },
  rudern: { hot: ['arms'], props: table, frames: [{ label: START, pose: board([8, 7], rise(29.6, 7), [5, 20], row) }, { label: END, pose: board([8, 7], rise(61, 7), [4, 20], row) }] },
  klimmzug: { hot: ['arms'], props: [{ box: [-60, 213, 120, 5] }], frames: [{ label: START, pose: pull(165) }, { label: END, pose: pull(203) }] },
  'liegestuetz-erhoeht': { hot: ['arms'], props: [{ box: [120, 0, 42, 45] }], frames: [{ label: START, pose: board([8, 13], rise(96.3, 13), [13, 2], edge) }, { label: END, pose: board([8, 13], rise(66, 13), [13, 2], edge) }] },
  liegestuetz: { hot: ['arms'], frames: [{ label: START, pose: board([8, 13], rise(56.7, 13), [11, 2], pushUp) }, { label: END, pose: board([8, 13], rise(21, 13), [11, 2], pushUp) }] },
  dips: { hot: ['arms'], props: [{ box: [55, 101, 90, 5] }, { box: [62, 0, 4, 101], faint: true }, { box: [134, 0, 4, 101], faint: true }], frames: [{ label: START, pose: dip([102, 160], 0.08) }, { label: END, pose: dip([112, 134], 0.38) }] },
  pistol: { hot: ['thighs'], frames: [{ label: START, pose: pistol([78, 85], 0.02, [126, 20]) }, { label: END, pose: pistol([56, 31], 0.72, [136, 38]) }] },
  bulgarisch: { hot: ['thighs'], props: [{ box: [-10, 0, 40, 40] }], frames: [{ label: START, pose: split([84, 83], 0.08) }, { label: END, pose: split([62, 47], 0.25) }] },
  wadenheben: { hot: ['shins'], props: [{ box: [94, 0, 46, 20] }, { box: [140, 0, 4, 185], faint: true }], frames: [{ label: 'Ferse tief', pose: calf([88, 18]) }, { label: 'Ferse hoch', pose: calf([93, 34]) }] },
  hollow: { hot: ['torso'], frames: [{ label: START, pose: hollow(0, 0) }, { label: 'Halten', pose: hollow(0.3, 0.26) }] },
  unterarmstuetz: { hot: ['torso'], frames: [{ label: 'Richtig', pose: plank([88, 25]) }, { label: 'Falsch: Hüfte hängt', pose: plank([88.8, 14]), wrong: true }] },
  seitstuetz: { hot: ['torso'], frames: [{ label: 'Richtig', pose: side([86.2, 30], 8.6) }, { label: 'Falsch: Hüfte sinkt', pose: side([91, 18.5], 13), wrong: true }] },
  'glute-bridge': { hot: ['thighs'], frames: [{ label: START, pose: bridge([80, 9], [11, 50]) }, { label: END, pose: bridge([84, 28.7], [9.8, 60]) }] },
  'bird-dog': { hot: ['torso'], frames: [{ label: START, pose: dog(false) }, { label: 'Halten', pose: dog(true) }] },
  einbeinstand: { hot: ['legs'], props: [{ box: [126, 0, 4, 185], faint: true }], frames: [{ label: 'Halten, Augen zu', pose: balance(false) }, { label: 'Leichter: Finger an der Wand', pose: balance(true) }] },
};
