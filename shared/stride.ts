import { METRICS, MIN_FPS, type Gait, type GaitResult, type Metric } from './gait.ts';

/** Bewertung der Laufstilwerte. Zielbereiche sind Orientierung aus Studien und Laufanalysen, keine festen Grenzen. */
export interface Spec {
  name: string; unit: string; digits: number; weight: number; group: 'takt' | 'landen' | 'stuetz' | 'haltung';
  good: [number, number]; outer: [number, number]; what: string; why: string;
  low?: Tip; high?: Tip;
}
export interface Tip { goal: string; text: string; drill: string }

const landing: Tip = { goal: 'Setz den Fuß näher am Körper auf.', text: 'Dein Fuß landet weiter vor dem Körper als nötig. Das bremst bei jedem Schritt und belastet Knie und Schienbein stärker.', drill: 'Lauf 4 × 1 Minute mit 5 % mehr Schritten pro Minute bei gleichem Tempo. Denk an kurze, leise Schritte und zieh den Fuß unter dich.' };

export const SPEC: Record<Metric, Spec> = {
  cadence: { name: 'Schrittfrequenz', unit: '/min', digits: 0, weight: 1.2, group: 'takt', good: [162, 182], outer: [142, 206],
    what: 'Schritte beider Füße pro Minute.', why: 'Etwas schnellere Schritte verkürzen den Aufsatz vor dem Körper und senken die Arbeit im Knie. Die oft genannten 180 sind kein Muss, der Wert steigt mit dem Tempo.',
    low: { goal: 'Mach etwas schnellere, kürzere Schritte.', text: 'Deine Schrittfrequenz ist niedrig. Schon 5 % mehr entlasten das Knie spürbar.', drill: 'Stell ein Metronom oder deine Uhr auf 5 % über deinen Wert und lauf damit 3 × 3 Minuten locker. Steigere erst nach zwei Wochen weiter.' },
    high: { goal: 'Lass den Schritten etwas mehr Raum.', text: 'Deine Schrittfrequenz ist für dieses Tempo sehr hoch. Das kostet Energie, wenn der Abdruck dabei zu kurz kommt.', drill: 'Lauf 4 × 80 m Steigerungen und drück dich dabei bewusst nach hinten ab, ohne den Fuß weiter vorn aufzusetzen.' } },
  contact: { name: 'Bodenkontakt', unit: 'ms', digits: 0, weight: 0.8, group: 'takt', good: [200, 262], outer: [140, 350],
    what: 'So lange steht ein Fuß pro Schritt am Boden.', why: 'Die Zeit sinkt mit dem Tempo. Für sich genommen sagt sie wenig über die Ökonomie, zusammen mit dem Auf und Ab zeigt sie, wie federnd du läufst.',
    high: { goal: 'Werde kürzer und federnder am Boden.', text: 'Deine Füße bleiben lange am Boden. Meist fehlt Spannung in Fuß und Wade.', drill: 'Zweimal pro Woche 3 × 20 s Sprunggelenkshüpfen oder Seilspringen, dazu 3 × 12 Wadenheben. Auf dem Lauf 4 × 80 m Steigerungen.' } },
  lean: { name: 'Vorlage', unit: '°', digits: 1, weight: 1, group: 'haltung', good: [2, 8], outer: [-5, 17],
    what: 'Neigung des Oberkörpers nach vorn, gemittelt über ganze Schritte.', why: 'Leichte Vorlage entlastet das Knie. Ab etwa 10° wandert der Aufsatz weiter nach vorn und der Aufprall wird härter.',
    low: { goal: 'Lehn dich ganz leicht nach vorn.', text: 'Dein Oberkörper ist sehr aufrecht oder leicht nach hinten geneigt. Dadurch landest du leichter auf der Ferse vor dem Körper.', drill: 'Vor dem Lauf 5 × nach vorn fallen lassen: gerade stehen, aus den Sprunggelenken kippen und im letzten Moment loslaufen. Das Gefühl 20 Sekunden halten.' },
    high: { goal: 'Richte den Oberkörper mehr auf.', text: 'Du beugst dich deutlich nach vorn. Der Fuß muss dann weiter vorn landen, und der untere Rücken arbeitet mehr.', drill: 'Denk an einen Faden am Scheitel und schau 20 m voraus. Dazu dreimal pro Woche Unterarmstütz und Brücke, je 3 × 40 s.' } },
  bounce: { name: 'Auf und Ab', unit: 'cm', digits: 1, weight: 1.5, group: 'takt', good: [5, 9], outer: [2.5, 14],
    what: 'Höhenunterschied von Hüfte und Schultern in jedem Schritt.', why: 'Weniger Hub geht in Studien am deutlichsten mit geringerem Energieverbrauch einher.',
    low: { goal: 'Lauf etwas federnder.', text: 'Du bewegst dich kaum auf und ab. Das kann ein schlurfender Schritt sein.', drill: 'Vor dem Lauf 3 × 20 m Kniehebelauf und 3 × 20 m Hopserlauf, dann locker ins Tempo gehen.' },
    high: { goal: 'Lauf flacher, weniger nach oben.', text: 'Du springst bei jedem Schritt recht hoch. Diese Energie fehlt nach vorn.', drill: 'Such dir einen Punkt auf Augenhöhe und halte ihn 4 × 1 Minute ruhig im Blick. Mit 5 % mehr Schritten geht es leichter.' } },
  overstride: { name: 'Aufsatz vor der Hüfte', unit: 'cm', digits: 1, weight: 1.5, group: 'landen', good: [6, 22], outer: [-4, 36],
    what: 'Abstand vom Knöchel zur Hüfte im Moment der Landung.', why: 'Je weiter vorn der Fuß landet, desto stärker bremst er. Gemessen ab der Hüfte, Laborsysteme rechnen teils ab dem Körperschwerpunkt und zeigen dann kleinere Werte.', high: landing },
  shank: { name: 'Schienbein beim Aufsetzen', unit: '°', digits: 1, weight: 1, group: 'landen', good: [-3, 8], outer: [-14, 19],
    what: 'Neigung des Unterschenkels. 0° ist senkrecht, plus heißt: Fuß vor dem Knie.', why: 'Ein fast senkrechtes Schienbein lässt das Knie den Stoß abfedern. In einer Studie mit 97 Läufern hing dieser Winkel mit der Leistung zusammen.', high: landing },
  foot: { name: 'Fußwinkel beim Aufsetzen', unit: '°', digits: 1, weight: 0.4, group: 'landen', good: [-12, 15], outer: [-28, 32],
    what: 'Sohle gegenüber dem flach stehenden Fuß. Über 8° ist Fersenlauf, unter −1,6° Vorfußlauf.', why: 'Kein Aufsatz ist grundsätzlich besser. Nur eine sehr steil gestellte Ferse geht mit mehr Belastung im Knie einher.',
    high: { goal: 'Lande flacher auf dem Fuß.', text: 'Deine Zehen zeigen beim Aufsetzen steil nach oben. Der Stoß geht dann hart über die Ferse.', drill: 'Lauf 5 × 30 Sekunden so leise wie möglich, am besten auf Rasen. Ziel ist eine flache Landung, kein erzwungener Vorfußlauf.' },
    low: { goal: 'Lass die Ferse kurz den Boden berühren.', text: 'Du landest sehr weit auf den Zehen. Das fordert Wade und Achillessehne stark.', drill: 'Lauf locker mit der Vorstellung, den ganzen Fuß abzulegen. Dazu 3 × 12 langsames Wadensenken an einer Stufe.' } },
  kneeIn: { name: 'Knie beim Aufsetzen', unit: '°', digits: 0, weight: 0.6, group: 'landen', good: [12, 28], outer: [0, 42],
    what: 'Beugung im Knie bei der Landung. 0° ist gestreckt.', why: 'Mit leicht gebeugtem Knie fängt die Muskulatur den Stoß ab.',
    low: { ...landing, goal: 'Lande mit lockerem, leicht gebeugtem Knie.', text: 'Dein Knie ist beim Aufsetzen fast gestreckt. Der Stoß geht dann direkt in Gelenk und Schienbein.' },
    high: { goal: 'Lauf etwas höher und aufrechter.', text: 'Dein Knie ist schon beim Aufsetzen stark gebeugt. Du läufst eher im Sitzen, das ermüdet den Oberschenkel.', drill: 'Denk an eine hohe Hüfte. Dazu zweimal pro Woche 3 × 10 Ausfallschritte und 3 × 12 Brücke.' } },
  kneeMid: { name: 'Knie im Stütz', unit: '°', digits: 0, weight: 0.8, group: 'stuetz', good: [37, 51], outer: [24, 64],
    what: 'Stärkste Beugung, während der Fuß am Boden steht.', why: 'Rund 45° sind üblich. Deutlich weniger dämpft schlecht, deutlich mehr kostet Kraft.',
    low: { goal: 'Gib im Knie mehr nach.', text: 'Dein Knie bleibt im Stütz recht steif. Der Körper dämpft den Stoß dann weniger.', drill: '3 × 10 langsame Kniebeugen auf einem Bein an der Wand, zweimal pro Woche. Beim Laufen auf weiche, leise Schritte achten.' },
    high: { goal: 'Halte das Bein im Stütz stabiler.', text: 'Du sinkst im Stütz tief ein. Das kostet bei jedem Schritt Kraft im Oberschenkel.', drill: 'Zweimal pro Woche 3 × 10 Ausfallschritte und 3 × 12 Wadenheben auf einem Bein. Dazu 4 × 80 m Steigerungen mit hoher Hüfte.' } },
  hip: { name: 'Bein nach hinten beim Abdruck', unit: '°', digits: 0, weight: 0.8, group: 'stuetz', good: [14, 32], outer: [0, 46],
    what: 'Neigung des Oberschenkels nach hinten, wenn der Fuß den Boden verlässt.', why: 'Kommt das Bein kaum nach hinten, holen sich viele die Schrittlänge vorn und landen zu weit vor dem Körper.',
    low: { goal: 'Drück dich weiter nach hinten ab.', text: 'Dein Oberschenkel kommt beim Abdruck kaum hinter die Hüfte. Oft sind die Hüftbeuger vom Sitzen verkürzt.', drill: 'Täglich 2 × 45 s Hüftbeuger im Kniestand dehnen, je Seite. Zweimal pro Woche 3 × 12 Brücke auf einem Bein.' } },
  elbow: { name: 'Ellenbogen', unit: '°', digits: 0, weight: 0.4, group: 'haltung', good: [65, 110], outer: [35, 155],
    what: 'Mittlerer Winkel zwischen Ober- und Unterarm.', why: 'Etwa ein rechter Winkel hält den Armschwung kurz und ruhig.',
    high: { goal: 'Winkle die Arme mehr an.', text: 'Deine Arme hängen recht lang. Der Schwung wird dann träge und bremst den Takt.', drill: 'Lauf 4 × 1 Minute mit etwa 90° im Ellenbogen. Die Hände ziehen an der Hüfte vorbei nach hinten, die Schultern bleiben tief.' },
    low: { goal: 'Lass die Arme lockerer schwingen.', text: 'Deine Arme sind eng angezogen. Das spannt Schultern und Nacken an.', drill: 'Schüttle beim Laufen alle 5 Minuten die Arme aus und nimm sie mit lockeren Händen wieder auf etwa 90° hoch.' } },
};
export const GROUPS: [Spec['group'], string][] = [['takt', 'Rhythmus'], ['landen', 'Aufsetzen'], ['stuetz', 'Stütz und Abdruck'], ['haltung', 'Oberkörper und Arme']];

/** Frequenz und Kontaktzeit hängen vom Tempo ab. Ohne Angabe gelten Werte für etwa 10,5 km/h. */
export function range(m: Metric, speed: number | null): Pick<Spec, 'good' | 'outer'> {
  const s = SPEC[m]; if (!speed && m === 'cadence') return { good: [s.good[0], 196], outer: [s.outer[0], 220] }; // Ohne Tempo ist ein schneller Takt kein Fehler.
  if (!speed || (m !== 'cadence' && m !== 'contact')) return s;
  const v = Math.max(6, Math.min(20, speed)) - 10.5; const d = Math.round(m === 'cadence' ? v * 2 : v * -12);
  return { good: [s.good[0] + d, s.good[1] + d], outer: [s.outer[0] + d, s.outer[1] + d] };
}
/** 5 im Zielbereich, darüber und darunter gleichmäßig fallend bis 1 */
export function score(m: Metric, v: number, speed: number | null): number {
  const { good: [a, b], outer: [lo, hi] } = range(m, speed); const s = SPEC[m];
  if (v >= a && v <= b) return 5; if ((v < a && !s.low) || (v > b && !s.high)) return 5;
  return 5 - 4 * Math.min(1, v < a ? (a - v) / (a - lo) : (v - b) / (hi - b));
}
export type Rated = { m: Metric; v: number; score: number; tip: Tip | null };
/** Wer schon schnelle Schritte macht, soll sie nicht noch schneller machen. */
const QUICK = 'Lauf 4 × 1 Minute mit gleichem Takt, aber kürzerem Griff nach vorn: Zieh den Fuß vor der Landung aktiv unter die Hüfte zurück. Davor 3 × 20 m Kniehebelauf mit Landung direkt unter dem Körper.';
export function rate(g: GaitResult): Rated[] {
  const quick = (g.values.cadence ?? 0) >= range('cadence', g.speed).good[1] - 14; const fit = (t: Tip | null) => (t && quick && t.drill.includes('5 % mehr Schritte') ? { ...t, drill: QUICK } : t);
  return METRICS.flatMap((m) => { const v = g.values[m]; if (v === null || (m === 'contact' && g.fps < MIN_FPS)) return [];
    const s = score(m, v, g.speed); return [{ m, v, score: s, tip: s < 4.5 ? fit((v < range(m, g.speed).good[0] ? SPEC[m].low : SPEC[m].high) ?? null) : null }]; });
}
const weigh = (l: [number, number][]) => { const w = l.reduce((t, x) => t + x[1], 0); return w ? l.reduce((t, x) => t + x[0] * x[1], 0) / w : 0; };
export const total = (r: Rated[]) => Math.round(weigh(r.map((x) => [x.score, SPEC[x.m].weight])) * 10) / 10;

/** Die wichtigsten Hebel zuerst, dieselbe Übung nie doppelt. */
export function tips(r: Rated[], n = 3): Rated[] {
  const seen = new Set<string>();
  return r.filter((x) => x.tip).sort((a, b) => (5 - b.score) * SPEC[b.m].weight - (5 - a.score) * SPEC[a.m].weight).filter((x) => !seen.has(x.tip!.drill) && seen.add(x.tip!.drill)).slice(0, n);
}
export const strike = (deg: number) => (deg > 8 ? 'Ferse' : deg < -1.6 ? 'Vorfuß' : 'Mittelfuß');

/** Anteile und Belastung aus dem Takt. Die Kraft folgt dem Sinusmodell von Morin u. a. (2005). */
export function rhythm(g: GaitResult) {
  const { cadence: c, contact, bounce } = g.values; if (!c || !contact || g.fps < MIN_FPS) return null;
  const step = 60_000 / c; const flight = Math.max(0, step - contact); const force = (Math.PI / 2) * (flight / contact + 1);
  return { step, flight, share: Math.min(1, contact / step), force, stiff: bounce ? (force * 9.81) / ((bounce / 100) * 0.75) : null };
}
export const CLASSES = ['A++', 'A+', 'A', 'B', 'C', 'D', 'E'] as const;
const FLOOR = [4.8, 4.4, 3.9, 3.3, 2.7, 2, -1];
/**
 * Einordnung der Laufökonomie. Auf und Ab, Federsteifigkeit und Schrittfrequenz zählen so stark, wie sie in der
 * Metaanalyse von Van Hooren u. a. (2024) mit dem Verbrauch zusammenhängen. Den Verbrauch selbst misst nur ein Labor.
 */
export function economy(g: GaitResult): (typeof CLASSES)[number] | null {
  const { cadence, bounce } = g.values; if (cadence === null || bounce === null) return null;
  const parts: [number, number][] = [[bounce < SPEC.bounce.good[0] ? 5 : score('bounce', bounce, null), 0.35], [score('cadence', cadence, g.speed), 0.2]];
  const k = rhythm(g)?.stiff; if (k) parts.push([1 + 4 * Math.max(0, Math.min(1, (k - 160) / 170)), 0.28]);
  const s = weigh(parts); return CLASSES[FLOOR.findIndex((f) => s >= f)];
}
export const before = (all: Gait[], g: Gait) => all[all.findIndex((x) => x.id === g.id) + 1] ?? null;

export const SOURCES: [string, string][] = [
  ['Souza 2016: Laufanalyse per Video', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC4714754'],
  ['Van Hooren u. a. 2024: Laufstil und Ökonomie', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC11127892'],
  ['Folland u. a. 2017: Technik und Leistung', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC5473370'],
  ['Heiderscheit u. a. 2011: Schrittfrequenz', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC3022995'],
  ['Genauigkeit der Erkennung per Smartphone', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC9866353/'],
];
