import { DurableObject } from 'cloudflare:workers';
import { addDays, isIsoDate, monday, todayIn, diffDays } from '../shared/dates.ts';
import { buildSessions, buildWeeks, RACE_SPEC, suggestBase, type FixedSession } from '../shared/planner.ts';
import { roster } from '../shared/shifts.ts';
import { adapt, adaptWeeks } from '../shared/adapt.ts';
import { DISH, FOOD, type Food } from '../shared/dishes.ts';
import { composeWeek, dayPools, nextDish, shoppingList, type Kitchen, type KitchenWeek, type MealDays } from '../shared/kitchen.ts';
import { toEvent } from '../shared/intervals.ts';
import { buildSteps, softTitle } from '../shared/workouts.ts';
import type { Activity, ActivityInput, Block, Connection, Link, Profile, ProfileData, ProfileSummary, Race, Session, Shift, Weight } from '../shared/types.ts';
import { GarminError, isTokens, normalizeActivity, normalizeWeight, pull, type GarminTokens } from './garmin.ts';
import { readRoster, VisionError, type Vision } from './roster.ts';
import { METRICS, MOMENTS, type Gait, type Metric, type Moment } from '../shared/gait.ts';
import { check, IcuError, remove, upsert } from './intervals.ts';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS logins (token TEXT PRIMARY KEY, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS attempts (ip TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS profiles (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, birth_year INTEGER, height_cm REAL, target_weight REAL,
  level TEXT NOT NULL, hours_max REAL NOT NULL, hours_base REAL NOT NULL, cycle_start TEXT NOT NULL,
  hr_max INTEGER, ftp INTEGER, calendar_url TEXT, calendar_synced TEXT, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS weights (profile_id TEXT NOT NULL, date TEXT NOT NULL, kg REAL NOT NULL, source TEXT NOT NULL, PRIMARY KEY (profile_id, date));
CREATE TABLE IF NOT EXISTS races (id TEXT PRIMARY KEY, profile_id TEXT NOT NULL, name TEXT NOT NULL, date TEXT NOT NULL, type TEXT NOT NULL, priority TEXT NOT NULL, location TEXT, goal TEXT, km REAL, climb INTEGER);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY, profile_id TEXT NOT NULL, key TEXT NOT NULL, date TEXT NOT NULL, slot TEXT NOT NULL, sport TEXT NOT NULL,
  title TEXT NOT NULL, minutes INTEGER NOT NULL, intensity INTEGER NOT NULL, steps TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'planned', moved INTEGER NOT NULL DEFAULT 0, activity_id TEXT, UNIQUE (profile_id, key));
CREATE INDEX IF NOT EXISTS sessions_date ON sessions (profile_id, date);
CREATE TABLE IF NOT EXISTS activities (
  profile_id TEXT NOT NULL, id TEXT NOT NULL, source TEXT NOT NULL, date TEXT NOT NULL, start TEXT NOT NULL, sport TEXT NOT NULL,
  type TEXT NOT NULL, name TEXT NOT NULL, seconds INTEGER NOT NULL, meters INTEGER, hr_avg INTEGER, hr_max INTEGER,
  power_avg INTEGER, power_norm INTEGER, elevation INTEGER, calories INTEGER, PRIMARY KEY (profile_id, id));
CREATE INDEX IF NOT EXISTS activities_date ON activities (profile_id, date);
CREATE TABLE IF NOT EXISTS blocks (id TEXT PRIMARY KEY, profile_id TEXT NOT NULL, date TEXT NOT NULL, label TEXT NOT NULL, source TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS blocks_date ON blocks (profile_id, date);
CREATE TABLE IF NOT EXISTS connections (profile_id TEXT PRIMARY KEY, provider TEXT NOT NULL, tokens TEXT NOT NULL, status TEXT NOT NULL, last_sync TEXT, message TEXT);
CREATE TABLE IF NOT EXISTS intervals (profile_id TEXT PRIMARY KEY, api_key TEXT NOT NULL, status TEXT NOT NULL, last_sync TEXT, message TEXT, dirty INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS pushed (profile_id TEXT NOT NULL, id TEXT NOT NULL, date TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY (profile_id, id));
CREATE TABLE IF NOT EXISTS kitchen (week TEXT PRIMARY KEY, days TEXT NOT NULL, bought TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS shifts (profile_id TEXT NOT NULL, date TEXT NOT NULL, start TEXT, end TEXT, PRIMARY KEY (profile_id, date));
CREATE TABLE IF NOT EXISTS photos (profile_id TEXT PRIMARY KEY, version TEXT NOT NULL, jpeg BLOB NOT NULL);
CREATE TABLE IF NOT EXISTS gaits (id TEXT PRIMARY KEY, profile_id TEXT NOT NULL, date TEXT NOT NULL, at INTEGER NOT NULL, data TEXT NOT NULL, jpeg BLOB NOT NULL);
CREATE TABLE IF NOT EXISTS pairings (code TEXT PRIMARY KEY, profile_id TEXT NOT NULL, expires INTEGER NOT NULL);
`;

const YEAR = 365 * 86400;
const COOKIE = 'aos';
const PBKDF2_ROUNDS = 25_000; // passt ins CPU-Budget des kostenlosen Tarifs
const MAX_BODY = 4_000_000;
const MAX_PHOTO = 600_000;
const MAX_GAITS = 40;

class HttpError extends Error { constructor(public status: number, msg: string) { super(msg); } }
const bad = (m: string): never => { throw new HttpError(400, m); };

const hex = (b: ArrayBuffer | Uint8Array) => [...(b instanceof Uint8Array ? b : new Uint8Array(b))].map((x) => x.toString(16).padStart(2, '0')).join('');
const random = (n: number) => hex(crypto.getRandomValues(new Uint8Array(n)));
const sha = async (s: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
async function derive(pw: string, salt: string): Promise<string> {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: PBKDF2_ROUNDS }, k, 256));
}
function same(a: string, b: string) {
  let d = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i % b.length);
  return d === 0;
}

const json = (v: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(v), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers } });

const text = (v: unknown, max: number, field: string): string => {
  const s = typeof v === 'string' ? v.trim() : '';
  return s && s.length <= max ? s : bad(`Bitte ${field} angeben.`);
};
const optText = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const number = (v: unknown, lo: number, hi: number, field: string): number =>
  typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : bad(`${field} muss zwischen ${lo} und ${hi} liegen.`);
const optNumber = (v: unknown, lo: number, hi: number, field: string) => (v === null || v === undefined ? null : number(v, lo, hi, field));
const oneOf = <T extends string>(v: unknown, list: readonly T[], field: string): T => (list.includes(v as T) ? (v as T) : bad(`${field} ist ungültig.`));
const date = (v: unknown): string => (isIsoDate(v) ? v : bad('Bitte ein gültiges Datum angeben.'));

const clock = (v: unknown): string => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : bad('Bitte eine gültige Uhrzeit angeben.'));

/** Ein Plan beginnt immer montags, spätestens in acht Wochen. */
const startDay = (v: unknown, today: string): string => {
  const d = date(v);
  return d === monday(d) && d >= monday(today) && d <= addDays(today, 56) ? d : bad('Der Plan kann nur an einem Montag in den nächsten acht Wochen beginnen.');
};

export class FamilyStore extends DurableObject {
  private sql: SqlStorage;
  private syncing = new Map<string, Promise<void>>();

  constructor(ctx: DurableObjectState, env: Cloudflare.Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(SCHEMA);
    this.migrate();
  }

  private all<T>(q: string, ...p: unknown[]): T[] { return this.sql.exec(q, ...(p as SqlStorageValue[])).toArray() as unknown as T[]; }
  private one<T>(q: string, ...p: unknown[]): T | null { return this.all<T>(q, ...p)[0] ?? null; }
  private run(q: string, ...p: unknown[]) { this.sql.exec(q, ...(p as SqlStorageValue[])); }

  /** Ergänzt ältere Datenbanken. Jeder Schritt läuft genau einmal. */
  private migrate() {
    if (!this.one("SELECT 1 FROM pragma_table_info('sessions') WHERE name = 'feel'")) this.run('ALTER TABLE sessions ADD COLUMN feel INTEGER');
    if (!this.one("SELECT 1 FROM pragma_table_info('profiles') WHERE name = 'day_rules'")) this.run('ALTER TABLE profiles ADD COLUMN day_rules TEXT');
    if (!this.one("SELECT 1 FROM pragma_table_info('profiles') WHERE name = 'routines'")) this.run('ALTER TABLE profiles ADD COLUMN routines TEXT');
    if (!this.one("SELECT 1 FROM pragma_table_info('races') WHERE name = 'km'")) { this.run('ALTER TABLE races ADD COLUMN km REAL'); this.run('ALTER TABLE races ADD COLUMN climb INTEGER'); }
    // Einmaliger Wunschstart: Vor dem 4. Januar 2027 angelegte Pläne beginnen an diesem Montag.
    const start = '2027-01-04';
    if (this.one("SELECT 1 FROM meta WHERE key = 'start-2027'")) return;
    this.ctx.storage.transactionSync(() => {
      this.run("INSERT INTO meta VALUES ('start-2027', '1')");
      if (this.today() >= start) return;
      for (const { id } of this.all<{ id: string }>('SELECT id FROM profiles WHERE cycle_start < ?', start)) this.restartPlan(this.profile(id), start);
    });
  }

  override async fetch(req: Request): Promise<Response> {
    try {
      return await this.route(req);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status);
      console.error('Unerwarteter Fehler', e instanceof Error ? e.message : 'unbekannt');
      return json({ error: 'Das hat nicht geklappt. Bitte noch einmal versuchen.' }, 500);
    }
  }

  // ---------- Routing ----------
  private async route(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname.slice(5).split('/').filter(Boolean);
    const m = req.method;
    let body: any = {};
    if (m !== 'GET') {
      // Ein JSON-Inhaltstyp erzwingt bei fremden Seiten eine CORS-Vorabfrage.
      if (!req.headers.get('Content-Type')?.startsWith('application/json')) throw new HttpError(415, 'JSON erwartet.');
      const raw = await req.text();
      if (raw.length > MAX_BODY) throw new HttpError(413, 'Zu viele Daten auf einmal.');
      try { body = raw ? JSON.parse(raw) : {}; } catch { bad('Ungültige Anfrage.'); }
      if (!body || typeof body !== 'object') bad('Ungültige Anfrage.');
    }
    const [a, id, sub, subId] = path;
    const configured = !!this.one("SELECT 1 FROM meta WHERE key = 'password'");

    if (a === 'state' && m === 'GET') return json({ configured, authed: await this.authed(req) });
    if (a === 'setup' && m === 'POST') {
      if (configured) throw new HttpError(409, 'Die App ist bereits eingerichtet.');
      return this.setPassword(url, body.password);
    }
    if (a === 'login' && m === 'POST') return this.login(req, url, body.password);
    if (a === 'pair' && m === 'POST') return this.finishPairing(body);
    if (!(await this.authed(req))) throw new HttpError(401, 'Bitte anmelden.');

    if (a === 'logout' && m === 'POST') {
      this.run('DELETE FROM logins WHERE token = ?', await sha(this.cookie(req)));
      return json({ ok: true }, 200, { 'Set-Cookie': `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax` });
    }
    if (a === 'password' && m === 'PUT') {
      if (!(await this.checkPassword(String(body.old ?? '')))) throw new HttpError(403, 'Das bisherige Passwort stimmt nicht.');
      return this.setPassword(url, body.password);
    }
    if (a === 'kitchen' && m === 'PUT') { this.saveKitchen(body); return json(this.kitchen()); }
    if (a === 'export' && m === 'GET') return this.exportAll();
    if (a !== 'profiles') throw new HttpError(404, 'Nicht gefunden.');

    if (!id) {
      if (m === 'GET') return json(this.summaries());
      if (m === 'POST') return json(this.createProfile(body), 201);
      throw new HttpError(405, 'Nicht erlaubt.');
    }
    const p = this.profile(id);
    if (!sub) {
      if (m === 'GET') return json(this.data(p));
      if (m === 'PUT') { this.updateProfile(p, body); return json(this.data(this.profile(id))); }
      if (m === 'DELETE') { this.deleteProfile(p.id); return json({ ok: true }); }
    }
    if (sub === 'photo') {
      if (m === 'GET') return this.photo(req, id);
      if (m === 'PUT') this.savePhoto(id, body.image);
      else if (m === 'DELETE') this.run('DELETE FROM photos WHERE profile_id = ?', id);
      else throw new HttpError(405, 'Nicht erlaubt.');
      return json({ ok: true });
    }
    if (sub === 'gaits') {
      if (m === 'GET' && subId) return this.gaitImage(id, subId);
      if (m === 'POST') this.saveGait(id, body);
      else if (m === 'DELETE' && subId) this.run('DELETE FROM gaits WHERE id = ? AND profile_id = ?', subId, id);
      else throw new HttpError(404, 'Nicht gefunden.');
      return json(this.data(p));
    }
    if (sub === 'races') {
      if (m === 'POST') this.saveRace(p, crypto.randomUUID(), body);
      else if (m === 'PUT' && subId && this.one('SELECT 1 FROM races WHERE id = ? AND profile_id = ?', subId, id)) this.saveRace(p, subId, body);
      else if (m === 'DELETE' && subId) {
        this.run('DELETE FROM races WHERE id = ? AND profile_id = ?', subId, id);
        this.run("DELETE FROM sessions WHERE profile_id = ? AND key = ? AND status = 'planned'", id, `race:${subId}`);
      } else throw new HttpError(404, 'Nicht gefunden.');
      this.replan(p);
      return json(this.data(p));
    }
    if (sub === 'weights') {
      if (m === 'PUT') {
        const d = date(body.date);
        if (d > this.today()) bad('Das Datum liegt in der Zukunft.');
        this.run("INSERT INTO weights VALUES (?, ?, ?, 'manuell') ON CONFLICT (profile_id, date) DO UPDATE SET kg = excluded.kg, source = 'manuell'", id, d, number(body.kg, 20, 350, 'Das Gewicht'));
      } else if (m === 'DELETE' && subId) this.run('DELETE FROM weights WHERE profile_id = ? AND date = ?', id, subId);
      else throw new HttpError(404, 'Nicht gefunden.');
      return json(this.data(p));
    }
    if (sub === 'sessions' && subId === 'move' && m === 'POST') { this.moveSessions(p, body.moves); return json(this.data(p)); }
    if (sub === 'sessions' && subId && m === 'PATCH') { this.patchSession(p, subId, body); return json(this.data(p)); }
    if (sub === 'plan' && m === 'POST') { this.restartPlan(p, body.start === undefined ? monday(this.today()) : startDay(body.start, this.today())); return json(this.data(this.profile(id))); }
    if (sub === 'blocks') {
      if (m === 'POST') this.addBlocks(p, body);
      else if (m === 'DELETE' && subId) this.run("DELETE FROM blocks WHERE id = ? AND profile_id = ? AND source = 'manuell'", subId, id);
      else throw new HttpError(404, 'Nicht gefunden.');
      this.replan(p);
      return json(this.data(p));
    }
    if (sub === 'shifts' && subId === 'read' && m === 'POST') return json(await this.readShifts(body));
    if (sub === 'shifts' && !subId && m === 'PUT') { this.saveShifts(p, body); return json(this.data(this.profile(id))); }
    if (sub === 'calendar') {
      if (m === 'GET') return this.calendarFeed(p);
      if (m === 'PUT') { this.saveCalendar(p, body); return json(this.data(p)); }
    }
    if (sub === 'activities' && m === 'POST') {
      const added = this.importActivities(p, body.activities);
      return json({ added, data: this.data(p) });
    }
    if (sub === 'garmin') {
      if (subId === 'pair' && m === 'POST') return json(await this.startPairing(p));
      if (subId === 'sync' && m === 'POST') { await this.sync(p.id); this.replan(p); return json(this.data(p)); }
      if (!subId && m === 'DELETE') { this.run('DELETE FROM connections WHERE profile_id = ?', id); return json(this.data(p)); }
    }
    if (sub === 'intervals') {
      if (subId === 'sync' && m === 'POST') { await this.push(p.id); return json(this.data(p)); }
      if (!subId && m === 'PUT') { await this.linkIntervals(p, body.key); return json(this.data(p)); }
      if (!subId && m === 'DELETE') { await this.unlinkIntervals(p); return json(this.data(p)); }
    }
    throw new HttpError(404, 'Nicht gefunden.');
  }

  // ---------- Anmeldung ----------
  private cookie(req: Request) { return new RegExp(`(?:^|;\\s*)${COOKIE}=([a-f0-9]{64})`).exec(req.headers.get('Cookie') ?? '')?.[1] ?? ''; }
  private async authed(req: Request) {
    const t = this.cookie(req);
    return !!t && !!this.one('SELECT 1 FROM logins WHERE token = ? AND expires > ?', await sha(t), Date.now());
  }
  private async issue(url: URL) {
    const token = random(32);
    this.run('DELETE FROM logins WHERE expires < ?', Date.now());
    this.run('INSERT INTO logins VALUES (?, ?)', await sha(token), Date.now() + YEAR * 1000);
    const secure = url.protocol === 'https:' ? '; Secure' : '';
    return json({ ok: true }, 200, { 'Set-Cookie': `${COOKIE}=${token}; Path=/; Max-Age=${YEAR}; HttpOnly; SameSite=Lax${secure}` });
  }
  private async setPassword(url: URL, pw: unknown) {
    if (typeof pw !== 'string' || pw.length < 10 || pw.length > 200) return bad('Das Passwort braucht mindestens 10 Zeichen.');
    const salt = random(16);
    const value = `${salt}:${await derive(pw, salt)}`;
    // Ein neues Passwort meldet alle anderen Geräte ab.
    this.run('DELETE FROM logins');
    this.run("INSERT INTO meta VALUES ('password', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value", value);
    return this.issue(url);
  }
  private async checkPassword(pw: string) {
    const row = this.one<{ value: string }>("SELECT value FROM meta WHERE key = 'password'");
    if (!row || pw.length > 200) return false;
    const [salt, hash] = row.value.split(':');
    return same(hash, await derive(pw, salt));
  }
  private async login(req: Request, url: URL, pw: unknown) {
    const ip = req.headers.get('CF-Connecting-IP') ?? 'lokal';
    const now = Date.now();
    this.run('DELETE FROM attempts WHERE at < ?', now - 15 * 60_000);
    const n = this.one<{ n: number }>('SELECT count(*) AS n FROM attempts WHERE ip = ?', ip)!.n;
    if (n >= 8) throw new HttpError(429, 'Zu viele Versuche. Bitte in 15 Minuten noch einmal probieren.');
    // Vor der Prüfung zählen, damit parallele Anfragen das Limit nicht umgehen.
    this.run('INSERT INTO attempts VALUES (?, ?)', ip, now);
    if (!(await this.checkPassword(String(pw ?? '')))) throw new HttpError(403, 'Das Passwort stimmt nicht.');
    this.run('DELETE FROM attempts WHERE ip = ?', ip);
    return this.issue(url);
  }

  // ---------- Profile ----------
  private today() { return todayIn(); }
  private profile(id: string): Profile {
    const p = this.one<Profile & { created?: number; calendar_synced?: string | null }>('SELECT *, (SELECT version FROM photos WHERE profile_id = profiles.id) AS photo FROM profiles WHERE id = ?', id);
    if (!p) throw new HttpError(404, 'Dieses Profil gibt es nicht mehr.');
    delete p.created; delete p.calendar_synced;
    const raw = p.day_rules as unknown as string | null;
    p.day_rules = raw ? JSON.parse(raw) : Array(7).fill(null);
    const list = (v: unknown) => (typeof v === 'string' ? JSON.parse(v) : []);
    p.routines = list(p.routines);
    return p;
  }
  private readProfile(b: any) {
    const year = +this.today().slice(0, 4);
    let cal = optText(b.calendar_url, 1000);
    if (cal) {
      cal = cal.replace(/^webcal:\/\//i, 'https://');
      let ok = false;
      try { ok = new URL(cal).protocol === 'https:'; } catch { /* unten gemeldet */ }
      if (!ok) bad('Der Kalender-Link muss mit https:// oder webcal:// beginnen.');
    }
    return {
      name: text(b.name, 40, 'einen Namen'),
      birth_year: optNumber(b.birth_year, 1920, year - 5, 'Das Geburtsjahr'),
      height_cm: optNumber(b.height_cm, 80, 230, 'Die Größe'),
      target_weight: optNumber(b.target_weight, 20, 350, 'Das Zielgewicht'),
      level: oneOf(b.level, ['einstieg', 'fortgeschritten', 'erfahren'] as const, 'Das Niveau'),
      hours_max: number(b.hours_max, 3, 25, 'Die Wochenstunden'),
      hr_max: optNumber(b.hr_max, 100, 230, 'Der Maximalpuls'),
      ftp: optNumber(b.ftp, 50, 600, 'Die FTP'),
      calendar_url: cal,
    };
  }
  private createProfile(b: any): ProfileData {
    if (this.one<{ n: number }>('SELECT count(*) AS n FROM profiles')!.n >= 8) bad('Mehr als acht Profile sind nicht möglich.');
    const v = this.readProfile(b); const id = crypto.randomUUID();
    this.run('INSERT INTO profiles (id, name, birth_year, height_cm, target_weight, level, hours_max, hours_base, cycle_start, hr_max, ftp, calendar_url, created) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)', id, v.name, v.birth_year, v.height_cm, v.target_weight, v.level,
      v.hours_max, suggestBase(null, v.hours_max), this.today() === monday(this.today()) ? this.today() : addDays(monday(this.today()), 7), v.hr_max, v.ftp, v.calendar_url, Date.now());
    const kg = optNumber(b.weight, 20, 350, 'Das Gewicht');
    if (kg) this.run("INSERT INTO weights VALUES (?, ?, ?, 'manuell')", id, this.today(), kg);
    const p = this.profile(id);
    this.replan(p);
    return this.data(p);
  }
  private updateProfile(p: Profile, b: any) {
    const v = this.readProfile(b);
    const routines = b.routines === undefined ? p.routines : !Array.isArray(b.routines) || b.routines.length > 10 ? bad('Ungültige Termine.')
      : b.routines.map((x: any) => ({ day: Math.round(number(x?.day, 0, 6, 'Der Wochentag')), label: text(x?.label, 40, 'einen Namen für den Termin'), time: clock(x?.time), minutes: Math.round(number(x?.minutes, 10, 240, 'Die Dauer')) }));
    if (b.day_rules !== undefined) {
      const ok = Array.isArray(b.day_rules) && b.day_rules.length === 7 && b.day_rules.every((r: unknown) => r === null || ['swim', 'bike', 'run', 'strength', 'off'].includes(r as string));
      if (!ok) bad('Die festen Tage sind ungültig.');
    }
    const base = v.hours_max === p.hours_max ? p.hours_base : suggestBase(this.recentHours(p.id), v.hours_max);
    this.run('UPDATE profiles SET name=?, birth_year=?, height_cm=?, target_weight=?, level=?, hours_max=?, hours_base=?, hr_max=?, ftp=?, calendar_url=? WHERE id=?',
      v.name, v.birth_year, v.height_cm, v.target_weight, v.level, v.hours_max, base, v.hr_max, v.ftp, v.calendar_url, p.id);
    if (b.day_rules !== undefined) {
      this.run('UPDATE profiles SET day_rules = ? WHERE id = ?', JSON.stringify(b.day_rules), p.id);
    }
    this.run('UPDATE profiles SET routines = ? WHERE id = ?', JSON.stringify(routines), p.id);
    if (v.calendar_url !== p.calendar_url) {
      this.run("DELETE FROM blocks WHERE profile_id = ? AND source = 'kalender'", p.id);
      this.run('UPDATE profiles SET calendar_synced = NULL WHERE id = ?', p.id);
    }
    this.replan(this.profile(p.id));
  }
  private deleteProfile(id: string) {
    for (const t of ['weights', 'races', 'sessions', 'activities', 'blocks', 'connections', 'pairings', 'intervals', 'pushed', 'photos', 'shifts', 'gaits']) this.run(`DELETE FROM ${t} WHERE profile_id = ?`, id);
    this.run('DELETE FROM profiles WHERE id = ?', id);
  }

  /** Nur angemeldet erreichbar. Der Browser fragt vor jeder Anzeige nach, damit nach dem Abmelden nichts übrig bleibt. */
  private photo(req: Request, id: string): Response {
    const p = this.one<{ version: string; jpeg: ArrayBuffer }>('SELECT version, jpeg FROM photos WHERE profile_id = ?', id);
    if (!p) throw new HttpError(404, 'Dieses Profil hat kein Foto.');
    const headers = { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-cache', ETag: `"${p.version}"`, 'X-Content-Type-Options': 'nosniff' };
    return req.headers.get('If-None-Match')?.includes(p.version) ? new Response(null, { status: 304, headers }) : new Response(p.jpeg, { headers });
  }
  private readJpeg(v: unknown): ArrayBuffer {
    let bytes = new Uint8Array();
    if (typeof v === 'string' && v.length < MAX_PHOTO * 1.4) try { bytes = Uint8Array.from(atob(v), (c) => c.charCodeAt(0)); } catch { /* unten gemeldet */ }
    if (bytes.length > MAX_PHOTO || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) bad('Dieses Foto lässt sich nicht speichern.');
    return bytes.buffer;
  }

  // ---------- Laufstil ----------
  /** Das Video bleibt auf dem Gerät. Hier landen nur die Messwerte und drei Standbilder. */
  private saveGait(id: string, b: any) {
    const r = b.result; if (!r || typeof r !== 'object' || !r.values || !b.joints) bad('Ungültige Analyse.');
    const values = Object.fromEntries(METRICS.map((k) => [k, optNumber(r.values[k], -400, 2000, 'Ein Messwert')])) as Record<Metric, number | null>;
    const joints = Object.fromEntries(MOMENTS.map((k) => { const l = b.joints[k]; if (!Array.isArray(l) || l.length !== 9) bad('Ungültige Analyse.');
      return [k, l.map((q: any) => [number(q?.[0], -2, 3, 'Ein Punkt'), number(q?.[1], -2, 3, 'Ein Punkt')])]; })) as Record<Moment, [number, number][]>;
    const data: Omit<Gait, 'id' | 'date'> = { values, joints, fps: number(r.fps, 1, 2000, 'Die Bildrate'), slow: number(r.slow, 0.1, 64, 'Die Zeitlupe'), strides: number(r.strides, 1, 200, 'Die Schritte'),
      turn: number(r.turn, 0, 20, 'Der Blickwinkel'), speed: optNumber(r.speed, 4, 30, 'Das Tempo') };
    this.run('INSERT INTO gaits VALUES (?,?,?,?,?,?)', crypto.randomUUID(), id, this.today(), Date.now(), JSON.stringify(data), this.readJpeg(b.image));
    this.run('DELETE FROM gaits WHERE profile_id = ? AND id NOT IN (SELECT id FROM gaits WHERE profile_id = ? ORDER BY at DESC LIMIT ?)', id, id, MAX_GAITS);
  }
  private gaitImage(profile: string, id: string): Response {
    const g = this.one<{ jpeg: ArrayBuffer }>('SELECT jpeg FROM gaits WHERE id = ? AND profile_id = ?', id, profile);
    if (!g) throw new HttpError(404, 'Dieses Bild gibt es nicht mehr.');
    return new Response(g.jpeg, { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-cache', 'X-Content-Type-Options': 'nosniff' } });
  }
  private savePhoto(id: string, v: unknown) {
    const jpeg = this.readJpeg(v);
    this.run('INSERT INTO photos VALUES (?, ?, ?) ON CONFLICT (profile_id) DO UPDATE SET version = excluded.version, jpeg = excluded.jpeg', id, random(8), jpeg);
  }

  private sessions(where: string, ...p: unknown[]): Session[] {
    return this.all<any>(`SELECT * FROM sessions WHERE ${where} ORDER BY date, minutes DESC`, ...p).map((s) => ({ ...s, steps: JSON.parse(s.steps) }));
  }
  private races(id: string) { return this.all<Race>('SELECT * FROM races WHERE profile_id = ? ORDER BY date', id); }

  /** Grundplan samt dem, was sich aus den letzten Trainings ergibt */
  private outlook(p: Profile, races: Race[]) {
    const today = this.today(); const base = buildWeeks(p, races, today); const from = addDays(today, -35);
    const adaptation = adapt(this.sessions('profile_id = ? AND date BETWEEN ? AND ?', p.id, from, today),
      this.all<Activity>('SELECT * FROM activities WHERE profile_id = ? AND date BETWEEN ? AND ?', p.id, from, today),
      base, p, today, !!this.one("SELECT 1 FROM connections WHERE profile_id = ? AND status = 'ok'", p.id));
    return { adaptation, weeks: adaptWeeks(base, adaptation, today, p.hours_max) };
  }

  private data(p: Profile): ProfileData {
    const today = this.today(); const races = this.races(p.id);
    return {
      profile: p, races, ...this.outlook(p, races), kitchen: this.kitchen(),
      sessions: this.sessions('profile_id = ? AND date >= ?', p.id, addDays(today, -120)),
      activities: this.all<Activity>('SELECT * FROM activities WHERE profile_id = ? AND date >= ? ORDER BY start DESC', p.id, addDays(today, -400)),
      weights: this.all<Weight>('SELECT date, kg, source FROM weights WHERE profile_id = ? ORDER BY date', p.id),
      shifts: this.all<Shift>('SELECT date, start, end FROM shifts WHERE profile_id = ? AND date >= ? ORDER BY date', p.id, addDays(monday(today), -7)),
      blocks: this.all<Block>('SELECT id, date, label, source FROM blocks WHERE profile_id = ? AND date >= ? ORDER BY date', p.id, monday(today)),
      connection: this.one<Connection>('SELECT provider, status, last_sync, message FROM connections WHERE profile_id = ?', p.id),
      intervals: this.one<Link>('SELECT status, last_sync, message, (SELECT count(*) FROM pushed WHERE profile_id = i.profile_id AND date >= ?) AS sent FROM intervals i WHERE profile_id = ?', today, p.id),
      gaits: this.all<{ id: string; date: string; data: string }>('SELECT id, date, data FROM gaits WHERE profile_id = ? ORDER BY at DESC', p.id).map(({ data, ...g }) => ({ ...JSON.parse(data), ...g })),
      calendar_synced: this.one<{ calendar_synced: string | null }>('SELECT calendar_synced FROM profiles WHERE id = ?', p.id)!.calendar_synced,
    };
  }
  private summaries(): ProfileSummary[] {
    const today = this.today(); const mo = monday(today); const so = addDays(mo, 6);
    return this.all<{ id: string }>('SELECT id FROM profiles ORDER BY created').map(({ id }) => ({
      profile: this.profile(id),
      week_seconds: this.one<{ s: number | null }>('SELECT sum(seconds) AS s FROM activities WHERE profile_id = ? AND date BETWEEN ? AND ?', id, mo, so)!.s ?? 0,
      week_planned_minutes: this.one<{ s: number | null }>("SELECT sum(minutes) AS s FROM sessions WHERE profile_id = ? AND date BETWEEN ? AND ? AND slot != 'race'", id, mo, so)!.s ?? 0,
      last_activity: this.one<Activity>('SELECT * FROM activities WHERE profile_id = ? ORDER BY start DESC LIMIT 1', id),
      next_race: this.one<Race>('SELECT * FROM races WHERE profile_id = ? AND date >= ? ORDER BY date LIMIT 1', id, today),
      weight: this.one<Weight>('SELECT date, kg, source FROM weights WHERE profile_id = ? ORDER BY date DESC LIMIT 1', id),
      today: this.sessions('profile_id = ? AND date = ?', id, today),
    }));
  }

  // ---------- Plan ----------
  private saveRace(p: Profile, id: string, b: any) {
    const types = Object.keys(RACE_SPEC) as Race['type'][];
    const d = date(b.date);
    if (d < addDays(this.today(), -400) || d > addDays(this.today(), 800)) bad('Das Datum liegt zu weit weg.');
    const type = oneOf(b.type, types, 'Die Distanz'); const free = type === 'run' || type === 'bike';
    const km = free ? optNumber(b.km, 1, 1000, 'Die Strecke in km') : null; const climb = free ? optNumber(b.climb, 0, 20000, 'Die Höhenmeter') : null;
    if (type === 'run' && !km) bad('Bitte die Strecke in Kilometern angeben.');
    this.run('INSERT INTO races (id, profile_id, name, date, type, priority, location, goal, km, climb) VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT (id) DO UPDATE SET name=excluded.name, date=excluded.date, type=excluded.type, priority=excluded.priority, location=excluded.location, goal=excluded.goal, km=excluded.km, climb=excluded.climb',
      id, p.id, text(b.name, 80, 'einen Namen für den Wettkampf'), d, type, oneOf(b.priority, ['A', 'B', 'C'] as const, 'Die Priorität'), optText(b.location, 80), optText(b.goal, 80), km, climb === null ? null : Math.round(climb));
  }

  /**
   * Plant ab heute neu. Erledigtes, Ausgelassenes, von Hand Verschobenes und
   * alles Vergangene bleibt unangetastet.
   */
  private replan(p: Profile) {
    const today = this.today();
    const blocked = new Set(this.all<{ date: string }>('SELECT DISTINCT date FROM blocks WHERE profile_id = ? AND date >= ?', p.id, today).map((b) => b.date));
    const races = this.races(p.id);
    const fixed = this.all<FixedSession>("SELECT key, date, slot, intensity, status FROM sessions WHERE profile_id = ? AND date >= ? AND (date < ? OR status != 'planned' OR moved = 1)", p.id, addDays(monday(today), -7), today);
    const { weeks, adaptation } = this.outlook(p, races);
    const plan = buildSessions(p, races, blocked, today, weeks, fixed, adaptation.softUntil,
      roster(this.all<Shift>('SELECT date, start, end FROM shifts WHERE profile_id = ? AND date >= ?', p.id, addDays(monday(today), -1))));
    this.ctx.storage.transactionSync(() => {
      this.run("DELETE FROM sessions WHERE profile_id = ? AND date >= ? AND status = 'planned' AND moved = 0", p.id, today);
      for (const s of plan) {
        if (s.date < today) continue;
        this.run('INSERT OR IGNORE INTO sessions (id, profile_id, key, date, slot, sport, title, minutes, intensity, steps) VALUES (?,?,?,?,?,?,?,?,?,?)',
          crypto.randomUUID(), p.id, s.key, s.date, s.slot, s.sport, s.title, s.minutes, s.intensity, JSON.stringify(s.steps));
      }
    });
    this.changed(p.id);
  }
  private recentHours(id: string): number | null {
    const mo = monday(this.today());
    const s = this.one<{ s: number | null }>("SELECT sum(seconds) AS s FROM activities WHERE profile_id = ? AND sport != 'other' AND date >= ? AND date < ?", id, addDays(mo, -28), mo)!.s;
    return s ? s / 3600 / 4 : null;
  }
  private restartPlan(p: Profile, start: string) {
    const today = this.today();
    this.run('UPDATE profiles SET cycle_start = ?, hours_base = ? WHERE id = ?', start, suggestBase(this.recentHours(p.id), p.hours_max), p.id);
    this.run("DELETE FROM sessions WHERE profile_id = ? AND date >= ? AND status = 'planned'", p.id, today);
    this.replan(this.profile(p.id));
  }
  private patchSession(p: Profile, sid: string, b: any) {
    const s = this.sessions('id = ? AND profile_id = ?', sid, p.id)[0];
    if (!s) throw new HttpError(404, 'Diese Einheit gibt es nicht mehr.');
    if (b.status !== undefined) {
      const st = oneOf(b.status, ['planned', 'done', 'skipped'] as const, 'Der Status');
      this.run('UPDATE sessions SET status = ?, activity_id = CASE WHEN ? = \'done\' THEN activity_id ELSE NULL END, feel = CASE WHEN ? = \'done\' THEN feel ELSE NULL END WHERE id = ?', st, st, st, sid);
    }
    if (b.feel !== undefined) {
      if (![1, 2, 3, 4].includes(b.feel)) bad('Das Gefühl ist ungültig.');
      if ((b.status ?? s.status) !== 'done') bad('Das Gefühl lässt sich erst nach dem Training eintragen.');
      this.run('UPDATE sessions SET feel = ? WHERE id = ?', b.feel, sid);
    }
    if (b.date !== undefined) bad('Bitte die App neu laden, dann noch einmal umlegen.');
    this.replan(p);
  }
  /** Legt eine Einheit samt den vorgeschlagenen Anpassungen in einem Schritt um. */
  private moveSessions(p: Profile, list: unknown) {
    if (!Array.isArray(list) || !list.length || list.length > 20) return bad('Ungültige Änderung.');
    const today = this.today();
    const moves = list.map((m: any) => {
      const s = this.sessions('id = ? AND profile_id = ?', String(m?.id), p.id)[0];
      if (!s) throw new HttpError(409, 'Der Plan hat sich inzwischen geändert. Bitte noch einmal umlegen.');
      const d = date(m.date);
      if (s.status !== 'planned' || s.slot === 'race' || s.slot === 'routine') bad('Nur geplante Einheiten lassen sich umlegen.');
      if (d < today) bad('Dieser Tag ist schon vorbei.');
      if (Math.abs(diffDays(s.date, d)) > 14) bad('Umlegen geht um höchstens 14 Tage.');
      const soft = m.soft === true;
      if (soft && s.slot !== 'runq' && s.slot !== 'bikeq') bad('Diese Einheit lässt sich nicht lockerer machen.');
      return { s, d, soft };
    });
    this.ctx.storage.transactionSync(() => {
      for (const { s, d, soft } of moves) {
        this.run('UPDATE sessions SET date = ?, moved = 1 WHERE id = ?', d, s.id);
        if (soft) {
          const steps = buildSteps({ slot: s.slot, minutes: s.minutes, step: 0, phase: 'grundlage', raceType: null, level: p.level, ftp: p.ftp, hrMax: p.hr_max, variant: 0 });
          this.run('UPDATE sessions SET title = ?, intensity = 2, steps = ? WHERE id = ?', softTitle(s.slot), JSON.stringify(steps), s.id);
        }
      }
    });
    this.changed(p.id);
  }
  private addBlocks(p: Profile, b: any) {
    const from = date(b.from); const to = date(b.to ?? b.from); const n = diffDays(from, to);
    if (n < 0 || n > 60) bad('Der Zeitraum muss zwischen einem und 61 Tagen liegen.');
    const label = optText(b.label, 80) ?? 'Keine Zeit';
    for (let i = 0; i <= n; i++) this.run("INSERT INTO blocks VALUES (?, ?, ?, ?, 'manuell')", crypto.randomUUID(), p.id, addDays(from, i), label);
  }

  // ---------- Dienstplan ----------
  /** Ersetzt die Einträge im Zeitraum. Schichtarten merkt sich das Profil für das nächste Mal. */
  /** Foto des Dienstplans ablesen. Gespeichert wird hier nichts, das macht erst saveShifts nach der Kontrolle. */
  private async readShifts(b: any) {
    const name = text(b.name, 60, 'den Namen auf dem Plan');
    if (typeof b.image !== 'string' || !/^\/9j\/[A-Za-z0-9+/]+=*$/.test(b.image)) bad('Das Foto ist kein JPEG.');
    try { return await readRoster((this.env as { AI?: Vision }).AI, b.image, name, this.today()); }
    catch (e) { if (e instanceof VisionError) throw new HttpError(e.status, e.message); throw e; }
  }
  private saveShifts(p: Profile, b: any) {
    const from = date(b.from); const to = date(b.to); const n = diffDays(from, to);
    if (n < 0 || n > 100) bad('Der Zeitraum ist zu lang.');
    if (!Array.isArray(b.days) || b.days.length > 101) return bad('Ungültiger Dienstplan.');
    const days: Shift[] = b.days.map((x: any) => {
      const start = x?.start == null ? null : clock(x.start); const end = x?.end == null ? null : clock(x.end);
      if ((start === null) !== (end === null) || (start && start === end)) bad('Bitte Beginn und Ende des Dienstes angeben.');
      return { date: date(x?.date), start, end };
    });
    if (days.some((d) => d.date < from || d.date > to)) bad('Ein Dienst liegt außerhalb des Zeitraums.');
    this.ctx.storage.transactionSync(() => {
      this.run('DELETE FROM shifts WHERE profile_id = ? AND date BETWEEN ? AND ?', p.id, from, to);
      for (const d of days) this.run('INSERT OR REPLACE INTO shifts VALUES (?, ?, ?, ?)', p.id, d.date, d.start, d.end);
    });
    this.replan(p);
  }

  // ---------- Kalender ----------
  private async calendarFeed(p: Profile): Promise<Response> {
    if (!p.calendar_url) return bad('Es ist kein Kalender verbunden.');
    const r = await fetch(p.calendar_url, { headers: { Accept: 'text/calendar' } }).catch(() => null);
    if (!r?.ok || !r.body) throw new HttpError(502, `Der Kalender ist nicht erreichbar${r ? ` (${r.status})` : ''}. Bitte den Link prüfen.`);
    return new Response(r.body, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' } });
  }
  private saveCalendar(p: Profile, b: any) {
    if (!Array.isArray(b.days) || b.days.length > 400) bad('Ungültige Kalenderdaten.');
    const days = b.days.map((d: any) => ({ date: date(d?.date), label: optText(d?.label, 80) ?? 'Termin' }));
    this.run("DELETE FROM blocks WHERE profile_id = ? AND source = 'kalender'", p.id);
    for (const d of days) this.run("INSERT INTO blocks VALUES (?, ?, ?, ?, 'kalender')", crypto.randomUUID(), p.id, d.date, d.label);
    this.run('UPDATE profiles SET calendar_synced = ? WHERE id = ?', new Date().toISOString(), p.id);
    this.replan(p);
  }

  // ---------- Trainings ----------
  private saveActivities(pid: string, list: ActivityInput[]): number {
    let added = 0;
    for (const a of list) {
      const known = this.one('SELECT 1 FROM activities WHERE profile_id = ? AND id = ?', pid, a.id);
      if (!known) {
        // Dieselbe Fahrt kann über Garmin und als Datei ankommen.
        const near = this.all<{ start: string; seconds: number }>('SELECT start, seconds FROM activities WHERE profile_id = ? AND date = ? AND sport = ?', pid, a.date, a.sport);
        if (near.some((n) => Math.abs(Date.parse(n.start + 'Z') - Date.parse(a.start + 'Z')) < 300_000 && Math.abs(n.seconds - a.seconds) < Math.max(120, a.seconds * 0.15))) continue;
        added++;
      }
      this.run('INSERT OR REPLACE INTO activities VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', pid, a.id, a.source, a.date, a.start, a.sport, a.type, a.name,
        a.seconds, a.meters, a.hr_avg, a.hr_max, a.power_avg, a.power_norm, a.elevation, a.calories);
      if (!known) this.match(pid, a);
    }
    return added;
  }
  /** Hakt die passende geplante Einheit desselben Tages ab. */
  private match(pid: string, a: ActivityInput) {
    const c = this.all<{ id: string }>(
      `SELECT id FROM sessions WHERE profile_id = ? AND date = ? AND status = 'planned' AND (sport = ? OR slot = 'recovery')
       ORDER BY slot = 'recovery', abs(minutes * 60 - ?) LIMIT 1`, pid, a.date, a.sport, a.seconds)[0];
    if (c) this.run("UPDATE sessions SET status = 'done', activity_id = ? WHERE id = ?", a.id, c.id);
  }
  private importActivities(p: Profile, list: unknown): number {
    if (!Array.isArray(list) || list.length > 3000) return bad('Bitte höchstens 3000 Trainings auf einmal importieren.');
    const sports = ['swim', 'bike', 'run', 'strength', 'other'] as const;
    const clean = list.map((a: any): ActivityInput => {
      const start = String(a?.start ?? '');
      if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(start)) bad('Eine Datei enthält kein gültiges Datum.');
      const n = (v: unknown, max: number) => (typeof v === 'number' && v > 0 && v <= max ? Math.round(v) : null);
      const source = oneOf(a.source, ['zwift', 'datei', 'garmin'] as const, 'Die Quelle');
      return {
        id: `f${date(start.slice(0, 10))}-${start.slice(11)}-${oneOf(a.sport, sports, 'Die Sportart')}`, source, date: start.slice(0, 10), start, sport: a.sport,
        type: optText(a.type, 60) ?? 'datei', name: optText(a.name, 120) ?? 'Training', seconds: Math.round(number(a.seconds, 1, 7 * 86400, 'Die Dauer')),
        meters: n(a.meters, 2e6), hr_avg: n(a.hr_avg, 250), hr_max: n(a.hr_max, 250), power_avg: n(a.power_avg, 2500), power_norm: n(a.power_norm, 2500),
        elevation: n(a.elevation, 20000), calories: n(a.calories, 50000),
      };
    });
    const first = !this.one('SELECT 1 FROM activities WHERE profile_id = ?', p.id);
    const added = this.saveActivities(p.id, clean);
    if (first && added) this.rebase(p.id); else this.replan(p);
    return added;
  }
  /** Sobald echte Trainings da sind, richtet sich der Startumfang danach. */
  private rebase(pid: string) {
    const p = this.profile(pid); const avg = this.recentHours(pid);
    if (avg) this.run('UPDATE profiles SET hours_base = ? WHERE id = ?', suggestBase(avg, p.hours_max), pid);
    this.replan(this.profile(pid));
  }

  // ---------- Garmin ----------
  private async startPairing(p: Profile) {
    const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const code = [...crypto.getRandomValues(new Uint8Array(12))].map((x) => abc[x % 32]).join('').replace(/(.{4})(?=.)/g, '$1-');
    this.run('DELETE FROM pairings WHERE profile_id = ? OR expires < ?', p.id, Date.now());
    this.run('INSERT INTO pairings VALUES (?, ?, ?)', await sha(code), p.id, Date.now() + 3600_000);
    return { code };
  }
  private async finishPairing(b: any) {
    const h = await sha(String(b.code ?? '').trim().toUpperCase());
    const row = this.one<{ profile_id: string }>('SELECT profile_id FROM pairings WHERE code = ? AND expires > ?', h, Date.now());
    if (!row) throw new HttpError(403, 'Der Code ist abgelaufen oder falsch. Bitte in der App einen neuen erzeugen.');
    if (b.check === true) return json({ ok: true, name: this.profile(row.profile_id).name });
    if (!isTokens(b.tokens)) return bad('Die Garmin-Anmeldung fehlt.');
    const pid = row.profile_id; const t = b.tokens;
    this.run('DELETE FROM pairings WHERE code = ?', h);
    this.run("INSERT OR REPLACE INTO connections VALUES (?, 'garmin', ?, 'ok', ?, NULL)", pid,
      JSON.stringify({ di_token: t.di_token, di_refresh_token: t.di_refresh_token, di_client_id: t.di_client_id }), new Date().toISOString());
    const first = !this.one('SELECT 1 FROM activities WHERE profile_id = ?', pid);
    const added = this.ingest(pid, Array.isArray(b.activities) ? b.activities.slice(0, 3000) : [], Array.isArray(b.weights) ? b.weights.slice(0, 2000) : []);
    if (first) this.rebase(pid); else this.replan(this.profile(pid));
    return json({ ok: true, added });
  }
  private ingest(pid: string, acts: unknown[], weights: unknown[]) {
    for (const w of weights.map(normalizeWeight)) {
      if (w) this.run("INSERT INTO weights VALUES (?, ?, ?, 'garmin') ON CONFLICT (profile_id, date) DO UPDATE SET kg = excluded.kg WHERE source = 'garmin'", pid, w.date, w.kg);
    }
    return this.saveActivities(pid, acts.map(normalizeActivity).filter((a) => a !== null));
  }
  private sync(pid: string): Promise<void> {
    const running = this.syncing.get(pid);
    if (running) return running;
    const job = this.doSync(pid).finally(() => this.syncing.delete(pid));
    this.syncing.set(pid, job);
    return job;
  }
  private async doSync(pid: string) {
    const c = this.one<{ tokens: string; last_sync: string | null }>('SELECT tokens, last_sync FROM connections WHERE profile_id = ?', pid);
    if (!c) return bad('Garmin ist noch nicht verbunden.');
    const today = this.today();
    const from = addDays(c.last_sync?.slice(0, 10) ?? addDays(today, -30), -3);
    try {
      const save = (t: GarminTokens) => this.run('UPDATE connections SET tokens = ? WHERE profile_id = ?', JSON.stringify(t), pid);
      const got = await pull(JSON.parse(c.tokens), from, today, save);
      // Zwischenzeitlich getrennt? Dann nichts mehr speichern.
      if (!this.one('SELECT 1 FROM connections WHERE profile_id = ?', pid)) return;
      this.ingest(pid, got.activities, got.weights);
      this.run("UPDATE connections SET status = 'ok', message = NULL, last_sync = ? WHERE profile_id = ?", new Date().toISOString(), pid);
    } catch (e) {
      const msg = e instanceof GarminError ? e.message : 'Garmin ist gerade nicht erreichbar. Der nächste Versuch läuft automatisch.';
      this.run("UPDATE connections SET status = 'error', message = ? WHERE profile_id = ?", msg, pid);
    }
  }
  async nightly() {
    for (const { id } of this.all<{ id: string }>('SELECT id FROM profiles')) {
      if (this.one('SELECT 1 FROM connections WHERE profile_id = ?', id)) await this.sync(id);
      this.replan(this.profile(id));
      await this.push(id);
    }
  }

  // ---------- Intervals.icu: Plan an Uhr und Zwift ----------
  private async linkIntervals(p: Profile, v: unknown) {
    const key = typeof v === 'string' ? v.trim() : '';
    if (!/^[\x21-\x7e]{8,200}$/.test(key)) return bad('Bitte den API-Schlüssel aus Intervals.icu einfügen.');
    try { await check(key); } catch (e) { throw new HttpError(400, e instanceof IcuError ? e.message : 'Der Schlüssel ließ sich nicht prüfen.'); }
    this.run('DELETE FROM pushed WHERE profile_id = ?', p.id);
    this.run("INSERT OR REPLACE INTO intervals (profile_id, api_key, status) VALUES (?, ?, 'ok')", p.id, key);
    await this.push(p.id);
  }
  private async unlinkIntervals(p: Profile) {
    const c = this.one<{ api_key: string }>('SELECT api_key FROM intervals WHERE profile_id = ?', p.id);
    const ids = this.all<{ id: string }>('SELECT id FROM pushed WHERE profile_id = ? AND date >= ?', p.id, this.today()).map((x) => x.id);
    this.run('DELETE FROM intervals WHERE profile_id = ?', p.id);
    this.run('DELETE FROM pushed WHERE profile_id = ?', p.id);
    // Aufräumen nach Möglichkeit; getrennt ist die Verbindung in jedem Fall.
    if (c && ids.length) await remove(c.api_key, ids).catch(() => {});
  }
  /** Merkt Änderungen vor. Gesendet wird gebündelt kurz darauf. */
  private changed(pid: string) {
    if (!this.one('SELECT 1 FROM intervals WHERE profile_id = ?', pid)) return;
    this.run('UPDATE intervals SET dirty = 1 WHERE profile_id = ?', pid);
    this.ctx.waitUntil(this.ctx.storage.setAlarm(Date.now() + 15_000));
  }
  override async alarm() {
    for (const { profile_id } of this.all<{ profile_id: string }>('SELECT profile_id FROM intervals WHERE dirty = 1')) await this.push(profile_id);
  }
  /** Sendet die nächsten zwei Wochen; Garmin und Zwift holen sich davon jeweils die kommenden Tage. */
  private async push(pid: string) {
    const c = this.one<{ api_key: string }>('SELECT api_key FROM intervals WHERE profile_id = ?', pid);
    if (!c) return;
    // Vor dem Senden zurücksetzen, damit Änderungen währenddessen nicht verloren gehen.
    this.run('UPDATE intervals SET dirty = 0 WHERE profile_id = ?', pid);
    const today = this.today(); const p = this.profile(pid);
    const want = new Map(this.sessions("profile_id = ? AND status = 'planned' AND date BETWEEN ? AND ?", pid, today, addDays(today, 13))
      .map((s) => toEvent(s, p.ftp)).filter((e) => e !== null).map((e) => [e.external_id, { e, body: JSON.stringify(e) }]));
    // Erledigtes bleibt drüben stehen, damit es dort dem Training zugeordnet werden kann.
    const done = new Set(this.sessions("profile_id = ? AND status = 'done' AND date >= ?", pid, today).map((s) => toEvent(s, p.ftp)?.external_id));
    const have = new Map(this.all<{ id: string; body: string }>('SELECT id, body FROM pushed WHERE profile_id = ? AND date >= ?', pid, today).map((x) => [x.id, x.body]));
    const gone = [...have.keys()].filter((id) => !want.has(id) && !done.has(id));
    const send = [...want.values()].filter((w) => have.get(w.e.external_id) !== w.body);
    const linked = () => !!this.one('SELECT 1 FROM intervals WHERE profile_id = ? AND api_key = ?', pid, c.api_key);
    try {
      if (gone.length) { await remove(c.api_key, gone); for (const id of gone) this.run('DELETE FROM pushed WHERE profile_id = ? AND id = ?', pid, id); }
      if (send.length) {
        await upsert(c.api_key, send.map((w) => w.e));
        if (linked()) for (const { e, body } of send) this.run('INSERT OR REPLACE INTO pushed VALUES (?, ?, ?, ?)', pid, e.external_id, e.start_date_local.slice(0, 10), body);
      }
      this.run('DELETE FROM pushed WHERE profile_id = ? AND date < ?', pid, today);
      this.run("UPDATE intervals SET status = 'ok', message = NULL, last_sync = ? WHERE profile_id = ?", new Date().toISOString(), pid);
    } catch (e) {
      const msg = e instanceof IcuError ? e.message : 'Intervals.icu ist gerade nicht erreichbar. Der nächste Versuch läuft automatisch.';
      this.run("UPDATE intervals SET status = 'error', message = ?, dirty = 1 WHERE profile_id = ?", msg, pid);
    }
  }

  // ---------- Küche: Gerichte und Einkauf für den ganzen Haushalt ----------
  private household(week: string) {
    return this.all<Pick<Session, 'date' | 'slot' | 'sport' | 'minutes' | 'intensity'>>(
      "SELECT date, slot, sport, minutes, intensity FROM sessions WHERE date BETWEEN ? AND ? AND status != 'skipped' ORDER BY profile_id, key", week, addDays(week, 6));
  }
  private saveWeek(w: Pick<KitchenWeek, 'start' | 'days' | 'bought'>) {
    this.run('INSERT INTO kitchen VALUES (?,?,?) ON CONFLICT (week) DO UPDATE SET days = excluded.days, bought = excluded.bought', w.start, JSON.stringify(w.days), JSON.stringify(w.bought));
  }
  /**
   * Solange niemand etwas abgehakt oder getauscht hat, folgen die Gerichte dem
   * Plan. Danach bleiben sie stehen, damit der Einkauf passt.
   */
  private kitchenWeek(start: string): KitchenWeek {
    const today = this.today(); const from = start > today ? start : today;
    const row = this.one<{ days: string; bought: string }>('SELECT days, bought FROM kitchen WHERE week = ?', start);
    let days: MealDays = row ? JSON.parse(row.days) : {}; const bought: KitchenWeek['bought'] = row ? JSON.parse(row.bought) : {};
    const sessions = this.household(start);
    const fixed = Object.keys(bought).length > 0 || Object.values(days).some((d) => d.before?.swapped || d.after?.swapped);
    if (!fixed) {
      const fresh = composeWeek(sessions, start, from, days);
      if (JSON.stringify(fresh) !== JSON.stringify(days)) { days = fresh; this.saveWeek({ start, days, bought }); }
    }
    const is = Object.entries(days).filter(([d]) => d >= from).flatMap(([d, m]) => Object.entries(m).map(([w, v]) => `${d} ${w} ${v!.pool}`)).sort().join();
    return { start, days, bought, stale: is !== dayPools(sessions, start, from).map((x) => x.join(' ')).sort().join() };
  }
  private kitchen(): Kitchen {
    const today = this.today(); const mo = monday(today); const week = this.kitchenWeek(mo);
    // Ab Freitag steht auch die nächste Woche da, sonst nur, wenn diese leer ist.
    const next = diffDays(mo, today) >= 4 || !Object.keys(week.days).some((d) => d >= today);
    return { persons: Number(this.one<{ value: string }>("SELECT value FROM meta WHERE key = 'persons'")?.value ?? 2), weeks: next ? [week, this.kitchenWeek(addDays(mo, 7))] : [week] };
  }
  private saveKitchen(b: any) {
    if (b.persons !== undefined) {
      if (!Number.isInteger(b.persons) || b.persons < 1 || b.persons > 8) bad('Bitte 1 bis 8 Personen wählen.');
      this.run("INSERT INTO meta VALUES ('persons', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value", String(b.persons)); return;
    }
    const k = this.kitchen(); const w = k.weeks.find((x) => x.start === b.week);
    if (!w) return bad('Diese Woche ist nicht mehr offen. Bitte lade neu.');
    if (typeof b.food === 'string') {
      if (!Object.hasOwn(FOOD, b.food)) bad('Unbekannte Zutat.');
      const f = b.food as Food; const need = shoppingList(w, k.persons).flatMap((g) => g.items).find((i) => i.food === f)?.grams;
      if (b.bought === true && need) w.bought[f] = need; else delete w.bought[f];
    } else if (b.swap && (b.swap.when === 'before' || b.swap.when === 'after')) {
      const day = isIsoDate(b.swap.date) && Object.hasOwn(w.days, b.swap.date) ? w.days[b.swap.date] : undefined;
      const meal = day?.[b.swap.when as 'before' | 'after'];
      if (!meal || !DISH.has(meal.dish)) return bad('Dieses Gericht gibt es nicht mehr. Bitte lade neu.');
      meal.dish = nextDish(meal); meal.swapped = true;
    } else if (b.renew === true) {
      const today = this.today(); w.days = composeWeek(this.household(w.start), w.start, w.start > today ? w.start : today, w.days);
    } else bad('Ungültige Anfrage.');
    this.saveWeek(w);
  }

  // ---------- Sicherung ----------
  private exportAll() {
    const out: Record<string, unknown> = { exported: new Date().toISOString() };
    // Ohne Passwort, Anmeldungen und Zugänge zu Garmin und Intervals.icu
    for (const t of ['profiles', 'weights', 'races', 'sessions', 'activities', 'blocks', 'shifts', 'kitchen']) out[t] = this.all(`SELECT * FROM ${t}`);
    out.gaits = this.all('SELECT id, profile_id, date, data FROM gaits');
    return json(out, 200, { 'Content-Disposition': `attachment; filename="athleten-os-${this.today()}.json"` });
  }
}
