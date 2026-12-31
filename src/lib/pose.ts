import loaderUrl from '@mediapipe/tasks-vision/vision_wasm_internal.js?url';
import wasmUrl from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url';
import type { PoseLandmarker } from '@mediapipe/tasks-vision';
import modelUrl from '../assets/pose_landmarker_full.task?url';
import { GaitError, measure, MOMENTS, slowFits, SLOWS, type GaitResult, type Moment, type PoseFrame, type Pt } from '../../shared/gait.ts';
import { fileFps } from './video.ts';

/** Ausschnitt des Bildes, 0 bis 1 */
export interface Crop { x: number; y: number; w: number; h: number }
export interface Options { heightCm: number | null; speed: number | null; slow: number | 'auto'; /** Schrittfrequenz laut Uhr, bestimmt die Zeitlupe genau */ cadence: number | null; start: number; crop: Crop | null; onFrame: (share: number, canvas: HTMLCanvasElement, p: Pt[] | null) => void; signal: AbortSignal }
export interface Analysis { result: GaitResult; joints: Record<Moment, [number, number][]>; sprite: string }

const WINDOW = 4.6; // Sekunden echtes Laufen, etwa sechs Doppelschritte
const MAX_FRAMES = 480; const MAX_FPS = 110; const SIDE = 720; const LOOKS = 66;

let ready: Promise<PoseLandmarker> | null = null;
/** Modell und Rechenkern kommen vom eigenen Server und bleiben danach im Gerätespeicher. Das Video verlässt das Gerät nicht. */
const landmarker = () => (ready ??= (async () => {
  const { PoseLandmarker } = await import('@mediapipe/tasks-vision'); const files = { wasmLoaderPath: loaderUrl, wasmBinaryPath: wasmUrl };
  const make = (delegate: 'GPU' | 'CPU') => PoseLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: modelUrl, delegate }, runningMode: 'VIDEO', numPoses: 1 });
  try { return await make('GPU'); } catch { return make('CPU'); }
})().catch((e) => { ready = null; throw e; }));

const once = (v: HTMLVideoElement, ev: string, ms: number, msg: string) => new Promise<void>((ok, no) => {
  const done = (f: () => void) => () => { clearTimeout(t); v.removeEventListener(ev, yes); v.removeEventListener('error', bad); f(); };
  const yes = done(ok); const bad = done(() => no(new GaitError(msg))); const t = setTimeout(bad, ms); v.addEventListener(ev, yes); v.addEventListener('error', bad);
});
const UNREADABLE = 'Dieses Video lässt sich hier nicht öffnen. Nimm es am besten direkt mit der Kamera deines Handys auf.';

export async function openVideo(file: File): Promise<HTMLVideoElement> {
  const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = URL.createObjectURL(file);
  const wait = once(v, 'loadeddata', 20_000, UNREADABLE); v.load(); await wait;
  if (!Number.isFinite(v.duration) || !v.videoWidth) throw new GaitError(UNREADABLE);
  return v;
}
export async function seek(v: HTMLVideoElement, t: number) {
  const to = Math.max(0, Math.min(t, v.duration - 0.001)); if (Math.abs(v.currentTime - to) < 1e-5 && v.readyState >= 2) return;
  const w = once(v, 'seeked', 8000, 'Das Video ließ sich nicht weiter lesen. Versuch es mit einem kürzeren Ausschnitt.'); const shown = painted(v); v.currentTime = to; await w; await shown;
}
let misses = 0;
/** Safari meldet „seeked“ oft, bevor das neue Bild da ist. Darum auf das gezeichnete Bild warten, aber nie lange. */
const painted = (v: HTMLVideoElement) => new Promise<void>((ok) => {
  if (!('requestVideoFrameCallback' in v)) return void setTimeout(ok, 30);
  let id = 0; const t = setTimeout(() => { misses++; v.cancelVideoFrameCallback(id); ok(); }, misses > 5 ? 60 : 250);
  id = v.requestVideoFrameCallback(() => { clearTimeout(t); misses = 0; ok(); });
});

export async function analyzeVideo(v: HTMLVideoElement, file: File, o: Options): Promise<Analysis> {
  const pose = await landmarker(); const native = (await fileFps(file)) ?? 30;
  const c = o.crop ?? { x: 0, y: 0, w: 1, h: 1 }; const sw = v.videoWidth * c.w; const sh = v.videoHeight * c.h; const k = Math.min(1, SIDE / Math.min(sw, sh), 1280 / Math.max(sw, sh));
  const canvas = document.createElement('canvas'); canvas.width = Math.round(sw * k); canvas.height = Math.round(sh * k); const g = canvas.getContext('2d', { willReadFrequently: true })!;
  const draw = () => g.drawImage(v, v.videoWidth * c.x, v.videoHeight * c.y, sw, sh, 0, 0, canvas.width, canvas.height);
  // Eigene Uhr mit großen Schritten: So glättet das Modell nicht selbst und die Zeitpunkte verrutschen nicht.
  let clock = performance.now();
  const look = (): Pt[] | null => {
    let out: Pt[] | null = null; clock += 200;
    pose.detectForVideo(canvas, clock, (r) => { const p = r.landmarks[0]; if (p && inside(p)) out = p.map((q) => [q.x * canvas.width, q.y * canvas.height, q.visibility ?? 0]); });
    return out;
  };
  // Jedes vermessene Bild bleibt klein gepackt erhalten. Ein zweiter Sprung an dieselbe Stelle kann ein anderes Bild liefern.
  const pack = () => new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', 0.9));
  const scan = async (from: number, step: number, count: number, a: number, b: number, keep?: Promise<Blob | null>[]) => {
    const out: PoseFrame[] = [];
    for (let i = 0; i < count; i++) {
      if (o.signal.aborted) throw new DOMException('', 'AbortError');
      // Mitte des Einzelbildes treffen, sonst liefern manche Browser das vorige.
      await seek(v, from + i * step + 0.5 / native); draw(); keep?.push(pack()); const p = look(); out.push({ t: i * step, p }); o.onFrame(a + ((b - a) * (i + 1)) / count, canvas, p);
      if (i % 4 === 3) await new Promise((r) => setTimeout(r));
    }
    return out;
  };
  const left = v.duration - 1 / native; let slow = o.slow === 'auto' ? 1 : o.slow; let first = 0;
  // Dateien mit hoher Bildrate laufen in echtem Tempo ab. Sonst zeigt ein kurzer Blick, ob es Zeitlupe ist.
  if (o.cadence || (o.slow === 'auto' && native < 70)) {
    first = 0.2;
    for (const [i, k] of SLOWS.entries()) {
      const step = Math.max(1, Math.round((native * k) / 30)) / native; const n = Math.min(LOOKS, Math.floor(left / step)); if (n < 20) break;
      const fit = slowFits(await scan(Math.max(0, Math.min(o.start, left - n * step)), step, n, i * 0.05, (i + 1) * 0.05), k, o.cadence);
      if (fit) { slow = fit; break; }
    }
  }
  const real = native * slow; const every = Math.max(1, Math.ceil(real / MAX_FPS)); const step = every / native;
  const count = Math.min(MAX_FRAMES, Math.floor((WINDOW * slow) / step), Math.floor(left / step));
  const from = Math.max(0, Math.min(o.start, left - count * step));
  if (count < 20) throw new GaitError('Das Video ist zu kurz. Nimm mindestens drei Sekunden Laufen auf.');
  const shots: Promise<Blob | null>[] = []; const frames = await scan(from, step, count, first, 0.97, shots);
  const m = measure(frames.map((f) => ({ ...f, t: f.t / slow })), { heightCm: o.heightCm, slow, speed: o.speed });

  // Drei Standbilder nebeneinander, eng um die Person geschnitten
  const box = around(MOMENTS.map((x) => m.points[x]), canvas); const H = 720; const W = Math.round((H * box.w) / box.h);
  const sheet = document.createElement('canvas'); sheet.width = W * 3; sheet.height = H; const s = sheet.getContext('2d')!; s.imageSmoothingQuality = 'high';
  const joints = {} as Record<Moment, [number, number][]>; const odd = m.side === 'right' ? 1 : 0;
  for (const [i, x] of MOMENTS.entries()) {
    const blob = await shots[m.at[x]]; if (!blob) throw new GaitError('Die Standbilder ließen sich nicht erstellen. Versuch es noch einmal.');
    const im = new Image(); im.src = await dataUrl(blob); await im.decode();
    s.drawImage(im, box.x, box.y, box.w, box.h, i * W, 0, W, H); const p = m.points[x];
    joints[x] = [7, 11, 13, 15, 23, 25, 27, 29, 31].map((j) => [round((p[j + odd][0] - box.x) / box.w), round((p[j + odd][1] - box.y) / box.h)]);
  }
  o.onFrame(1, canvas, null);
  let q = 0.82; let url = sheet.toDataURL('image/jpeg', q); while (url.length > 700_000 && q > 0.4) url = sheet.toDataURL('image/jpeg', (q -= 0.12));
  const { side: _s, dir: _d, at: _a, points: _p, ...result } = m;
  return { result, joints, sprite: url.split(',')[1] };
}
/** Wer aus dem Bild läuft, bekommt sonst geratene Beine. */
const inside = (p: { x: number; y: number }[]) => [11, 12, 23, 24, 27, 28].every((j) => p[j].x > -0.02 && p[j].x < 1.02 && p[j].y > -0.02 && p[j].y < 1.02);
const round = (x: number) => Math.round(x * 1000) / 1000;
const dataUrl = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = no; r.readAsDataURL(b); });
/** Gemeinsamer Bildausschnitt im Hochformat 3:4 mit etwas Luft */
function around(ps: Pt[][], c: HTMLCanvasElement) {
  const xs = ps.flatMap((p) => p.map((q) => q[0])); const ys = ps.flatMap((p) => p.map((q) => q[1]));
  let h = (Math.max(...ys) - Math.min(...ys)) * 1.24; let w = Math.max((Math.max(...xs) - Math.min(...xs)) * 1.15, h * 0.75); h = Math.max(h, w / 0.75);
  if (h > c.height) { h = c.height; w = h * 0.75; } if (w > c.width) { w = c.width; h = w / 0.75; if (h > c.height) h = c.height; }
  const mid = (a: number[]) => (Math.max(...a) + Math.min(...a)) / 2; const put = (m: number, s: number, max: number) => Math.max(0, Math.min(max - s, m - s / 2));
  return { x: put(mid(xs), w, c.width), y: put(mid(ys) - h * 0.02, h, c.height), w, h };
}
