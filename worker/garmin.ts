import type { ActivityInput, Sport } from '../shared/types.ts';

// Garmin bietet Privatpersonen keine offizielle API. Diese Aufrufe entsprechen
// denen der Garmin-Connect-App (siehe python-garminconnect).
const HEADERS = {
  'User-Agent': 'GCM-Android-5.23',
  'X-Garmin-User-Agent': 'com.garmin.android.apps.connectmobile/5.23; ; Google/sdk_gphone64_arm64/google; Android/33; Dalvik/2.1.0',
  'X-Garmin-Paired-App-Version': '10861', 'X-Garmin-Client-Platform': 'Android', 'X-App-Ver': '10861',
  'X-Lang': 'en', 'X-GCExperience': 'GC5', 'Accept-Language': 'en-US,en;q=0.9', Accept: 'application/json',
};
const TOKEN_URL = 'https://diauth.garmin.com/di-oauth2-service/oauth/token';
const API = 'https://connectapi.garmin.com';

export interface GarminTokens { di_token: string; di_refresh_token: string; di_client_id: string }
export class GarminError extends Error {}

export const isTokens = (t: any): t is GarminTokens =>
  !!t && ['di_token', 'di_refresh_token', 'di_client_id'].every((k) => typeof t[k] === 'string' && t[k].length > 0 && t[k].length < 8000);

function expiresSoon(jwt: string): boolean {
  try {
    const b = jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return Date.now() / 1000 > Number(JSON.parse(atob(b)).exp) - 900;
  } catch { return true; }
}

async function refresh(t: GarminTokens): Promise<GarminTokens> {
  const r = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { ...HEADERS, Authorization: `Basic ${btoa(`${t.di_client_id}:`)}`, 'Content-Type': 'application/x-www-form-urlencoded', 'Cache-Control': 'no-cache' },
    body: new URLSearchParams({ grant_type: 'refresh_token', client_id: t.di_client_id, refresh_token: t.di_refresh_token }),
  });
  if (r.status === 400 || r.status === 401) throw new GarminError('Die Garmin-Anmeldung ist abgelaufen. Bitte neu verbinden.');
  if (!r.ok) throw new GarminError(`Garmin nimmt die Anfrage gerade nicht an (${r.status}). Der nächste Versuch läuft automatisch.`);
  const d = (await r.json()) as any;
  if (typeof d.access_token !== 'string') throw new GarminError('Garmin hat unerwartet geantwortet.');
  return { di_token: d.access_token, di_refresh_token: d.refresh_token ?? t.di_refresh_token, di_client_id: t.di_client_id };
}

async function get(t: GarminTokens, path: string): Promise<any> {
  const r = await fetch(API + path, { headers: { ...HEADERS, Authorization: `Bearer ${t.di_token}` } });
  if (r.status === 204) return null;
  if (r.status === 401) throw new GarminError('Garmin lehnt die Anmeldung ab. Bitte neu verbinden.');
  if (!r.ok) throw new GarminError(`Garmin nimmt die Anfrage gerade nicht an (${r.status}). Der nächste Versuch läuft automatisch.`);
  return r.json();
}

export async function pull(t: GarminTokens, from: string, to: string, save: (t: GarminTokens) => void) {
  let tok = t;
  if (expiresSoon(tok.di_token)) {
    tok = await refresh(tok);
    save(tok); // sofort sichern: der alte Refresh-Token gilt danach nicht mehr
  }
  const activities: unknown[] = [];
  for (let start = 0; start < 200; start += 20) {
    const page = await get(tok, `/activitylist-service/activities/search/activities?start=${start}&limit=20&startDate=${from}&endDate=${to}`);
    if (!Array.isArray(page) || !page.length) break;
    activities.push(...page);
    if (page.length < 20) break;
  }
  // Fehlende Gewichtsdaten sollen den Trainingsabgleich nicht verhindern.
  const w = await get(tok, `/weight-service/weight/dateRange?startDate=${from}&endDate=${to}`).catch(() => null);
  return { activities, weights: Array.isArray(w?.dateWeightList) ? w.dateWeightList : [] };
}

export function sportOf(type: string): Sport {
  const t = type.toLowerCase();
  if (t.includes('swim')) return 'swim';
  if (t.includes('motor')) return 'other';
  if (/cycling|biking|ride|bmx|cyclocross/.test(t)) return 'bike';
  if (/run|treadmill/.test(t)) return 'run';
  if (/strength|calisthenics|pilates|yoga|hiit|mobility/.test(t)) return 'strength';
  return 'other';
}

const num = (v: unknown, max: number): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= max ? v : null;

export function normalizeActivity(a: any): ActivityInput | null {
  const start = String(a?.startTimeLocal ?? '').replace(' ', 'T').slice(0, 19);
  const seconds = num(a?.duration, 7 * 86400);
  if (!a?.activityId || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(start) || !seconds) return null;
  const type = String(a.activityType?.typeKey ?? 'other').slice(0, 60);
  const name = String(a.activityName ?? 'Training').slice(0, 120);
  const zwift = String(a.manufacturer ?? '').toUpperCase() === 'ZWIFT' || /^zwift\b/i.test(name);
  const r = (v: number | null) => (v === null ? null : Math.round(v));
  return {
    id: `g${a.activityId}`, source: zwift ? 'zwift' : 'garmin', date: start.slice(0, 10), start, sport: sportOf(type), type, name,
    seconds: Math.round(seconds), meters: r(num(a.distance, 2e6)), hr_avg: r(num(a.averageHR, 250)), hr_max: r(num(a.maxHR, 250)),
    power_avg: r(num(a.avgPower, 2500)), power_norm: r(num(a.normPower, 2500)), elevation: r(num(a.elevationGain, 20000)), calories: r(num(a.calories, 50000)),
  };
}

export function normalizeWeight(w: any): { date: string; kg: number } | null {
  const g = num(w?.weight, 400000);
  if (!g || !/^\d{4}-\d{2}-\d{2}$/.test(String(w?.calendarDate))) return null;
  const kg = Math.round(g / 100) / 10;
  return kg >= 20 && kg <= 350 ? { date: w.calendarDate, kg } : null;
}
