import type { ActivityInput, Sport } from '../../shared/types.ts';

const pad = (n: number) => String(n).padStart(2, '0');
const localIso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
const base = { hr_avg: null, hr_max: null, power_avg: null, power_norm: null, elevation: null, calories: null, meters: null };

export async function readFile(file: File): Promise<ActivityInput[]> {
  const n = file.name.toLowerCase();
  if (n.endsWith('.fit')) return readFit(new Uint8Array(await file.arrayBuffer()), file.name);
  if (n.endsWith('.csv')) return readCsv(await file.text());
  throw new Error(`${file.name}: Bitte eine .fit- oder .csv-Datei wählen.`);
}

const FIT_SPORT: Record<string, Sport> = { cycling: 'bike', running: 'run', swimming: 'swim', training: 'strength', fitnessEquipment: 'strength' };

export async function readFit(bytes: Uint8Array, name: string): Promise<ActivityInput[]> {
  const { Decoder, Stream } = await import('@garmin/fitsdk');
  const stream = Stream.fromByteArray(Array.from(bytes));
  if (!Decoder.isFIT(stream)) throw new Error(`${name} ist keine gültige FIT-Datei.`);
  const { messages } = new Decoder(stream).read() as { messages: any };
  const maker = messages.fileIdMesgs?.[0]?.manufacturer;
  // Zwift meldet sich als Hersteller „zwift“ (Nummer 260).
  const zwift = maker === 'zwift' || maker === 260;
  const out = (messages.sessionMesgs ?? []).flatMap((s: any): ActivityInput[] => {
    const start = s.startTime instanceof Date ? s.startTime : null;
    const seconds = s.totalTimerTime ?? s.totalElapsedTime;
    if (!start || !seconds) return [];
    const sport = FIT_SPORT[s.sport] ?? 'other';
    return [{
      ...base, id: '', source: zwift ? 'zwift' : 'datei', date: localIso(start).slice(0, 10), start: localIso(start), sport,
      type: String(s.subSport ?? s.sport ?? 'datei'), name: zwift ? (sport === 'run' ? 'Zwift Lauf' : 'Zwift Fahrt') : name.replace(/\.fit$/i, ''),
      seconds: Math.round(seconds), meters: s.totalDistance ?? null, hr_avg: s.avgHeartRate ?? null, hr_max: s.maxHeartRate ?? null,
      power_avg: s.avgPower ?? null, power_norm: s.normalizedPower ?? null, elevation: s.totalAscent ?? null, calories: s.totalCalories ?? null,
    }];
  });
  if (!out.length) throw new Error(`${name} enthält kein Training.`);
  return out;
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = []; let cell = ''; let q = false;
  const src = text.replace(/^\uFEFF/, '');
  const sep = (src.split('\n')[0].match(/;/g)?.length ?? 0) > (src.split('\n')[0].match(/,/g)?.length ?? 0) ? ';' : ',';
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) { if (c === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}

function csvSport(t: string): Sport {
  const s = t.toLowerCase();
  if (/swim|schwimm/.test(s)) return 'swim';
  if (/cycl|bik|ride|rad|fahrrad|mtb/.test(s)) return 'bike';
  if (/run|lauf|treadmill/.test(s)) return 'run';
  if (/strength|kraft|yoga|pilates|hiit|calisthenics/.test(s)) return 'strength';
  return 'other';
}

/** „Alle Aktivitäten“-Export von Garmin Connect, deutsch oder englisch. */
export function readCsv(text: string): ActivityInput[] {
  const [head, ...rows] = parseCsv(text);
  const col = (...names: RegExp[]) => (head ?? []).findIndex((h) => names.some((n) => n.test(h.trim())));
  const c = {
    type: col(/^activity type$/i, /^aktivitätstyp$/i), date: col(/^date$/i, /^datum$/i), title: col(/^title$/i, /^titel$/i, /^name$/i),
    dist: col(/^distan(ce|z)$/i), time: col(/^time$/i, /^zeit$/i), hr: col(/^avg hr$/i, /^(ø|durchschn.*) herzfrequenz$/i), max: col(/^max hr$/i, /^max.*herzfrequenz$/i),
    cal: col(/^calories$/i, /^kalorien$/i), up: col(/^total ascent$/i, /^(gesamt)?anstieg( gesamt)?$/i, /^positiver höhenunterschied$/i),
    pw: col(/^avg power$/i, /^(ø|durchschn.*) leistung$/i), np: col(/^normalized power/i),
  };
  if (c.type < 0 || c.date < 0 || c.time < 0) throw new Error('Diese CSV-Datei ist kein Aktivitäten-Export von Garmin Connect.');
  const german = /aktivit/i.test(head[c.type]);
  const num = (r: string[], i: number) => {
    if (i < 0) return null;
    const raw = (r[i] ?? '').trim();
    const v = parseFloat(german ? raw.replace(/\./g, '').replace(',', '.') : raw.replace(/,/g, ''));
    return Number.isFinite(v) && v > 0 ? v : null;
  };
  return rows.flatMap((r): ActivityInput[] => {
    const start = (r[c.date] ?? '').trim().replace(' ', 'T');
    const t = (r[c.time] ?? '').split(':').map((x) => parseFloat(x.replace(',', '.')));
    const seconds = t.some(Number.isNaN) ? 0 : t.reduce((s, x) => s * 60 + x, 0);
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(start) || seconds < 1) return [];
    const sport = csvSport(r[c.type]); const name = (r[c.title] ?? '').trim() || r[c.type]; const d = num(r, c.dist);
    return [{
      ...base, id: '', source: /zwift/i.test(name) ? 'zwift' : 'datei', date: start.slice(0, 10), start, sport, type: r[c.type], name,
      seconds: Math.round(seconds), meters: d === null ? null : Math.round(sport === 'swim' ? d : d * 1000),
      hr_avg: num(r, c.hr), hr_max: num(r, c.max), calories: num(r, c.cal), elevation: num(r, c.up), power_avg: num(r, c.pw), power_norm: num(r, c.np),
    }];
  });
}
