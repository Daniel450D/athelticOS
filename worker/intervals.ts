import type { IcuEvent } from '../shared/intervals.ts';

// Intervals.icu ist Partner von Garmin und Zwift und reicht geplante Einheiten weiter.
// Die App sendet dorthin nur den Plan, keine Trainings, kein Gewicht und keine Namen.
const API = 'https://intervals.icu/api/v1/athlete/0';
export class IcuError extends Error {}

async function call(key: string, method: string, path: string, body?: unknown): Promise<void> {
  let r: Response;
  try {
    r = await fetch(API + path, {
      method, signal: AbortSignal.timeout(20_000),
      headers: { Authorization: `Basic ${btoa(`API_KEY:${key}`)}`, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  } catch { throw new IcuError('Intervals.icu ist gerade nicht erreichbar. Der nächste Versuch läuft automatisch.'); }
  await r.body?.cancel();
  if (r.status === 401 || r.status === 403) throw new IcuError('Intervals.icu lehnt den Schlüssel ab. Bitte neu verbinden.');
  if (!r.ok) throw new IcuError(`Intervals.icu nimmt die Einheiten gerade nicht an (${r.status}). Der nächste Versuch läuft automatisch.`);
}

export const check = (key: string) => call(key, 'GET', '');
export const upsert = (key: string, events: IcuEvent[]) => call(key, 'POST', '/events/bulk?upsert=true', events);
export const remove = (key: string, ids: string[]) => call(key, 'PUT', '/events/bulk-delete', ids.map((external_id) => ({ external_id })));
