import { describe, expect, it } from 'vitest';
import { adapt, adaptWeeks, strain } from '../shared/adapt.ts';
import { addDays } from '../shared/dates.ts';
import { toEvent, workoutText, workSeconds } from '../shared/intervals.ts';
import { buildSessions, buildWeeks } from '../shared/planner.ts';
import { buildSteps } from '../shared/workouts.ts';
import type { Activity, Race, Session } from '../shared/types.ts';

const start = '2027-01-04';
const profile = { hours_base: 6, hours_max: 9, cycle_start: start, level: 'fortgeschritten' as const, ftp: 200, hr_max: 180 };
const none = new Set<string>();
const weeks = (today: string) => buildWeeks(profile, [], today);
const plan = (today = start, races: Race[] = []): Session[] => buildSessions(profile, races, none, today).map((s, i) => ({ ...s, id: String(i), profile_id: 'p', status: 'planned', moved: 0, activity_id: null, feel: null }));
const upTo = (d: string, o: Partial<Session> = { status: 'done' }) => plan().map((s) => (s.date < d ? { ...s, ...o } : s));
const act = (o: Partial<Activity>): Activity => ({ id: 'a', profile_id: 'p', source: 'garmin', date: start, start: `${start}T18:00:00`, sport: 'run', type: 'running', name: 'x', seconds: 3600, meters: null, hr_avg: null, hr_max: null, power_avg: null, power_norm: null, elevation: null, calories: null, ...o });
const W2 = addDays(start, 7); const W3 = addDays(start, 14);

describe('Plan startet später', () => {
  it('plant vor dem Startmontag nichts und beginnt mit Woche 1', () => {
    const t = '2026-12-29';
    expect(weeks(t)[0]).toMatchObject({ start, cycle: 1 });
    expect(plan(t).every((s) => s.date >= start)).toBe(true);
    expect(adapt(plan(t), [], weeks(t), profile, t, true)).toEqual({ factor: 1, softUntil: null, notes: [] });
  });
  it('zählt Tage vor dem Start nicht als verpasst', () => {
    const old = [{ ...plan()[0], date: '2026-12-30' }];
    expect(adapt([...old, ...plan()], [], weeks(start), profile, start, true).factor).toBe(1);
  });
});

describe('Umfang', () => {
  it('bleibt gleich, wenn alles erledigt ist', () => expect(adapt(upTo(W2), [], weeks(W2), profile, W2, true).factor).toBe(1));
  it('sinkt nach einer verpassten Woche und kehrt schrittweise zurück', () => {
    const a = adapt(plan(), [], weeks(W2), profile, W2, true);
    expect(a.factor).toBe(0.7);
    const base = weeks(W2); const w = adaptWeeks(base, a, W2, 9);
    expect(w[0]).toEqual(base[0]);
    expect(w[1].hours).toBeCloseTo(base[1].hours * 0.7, 0); expect(w[2].hours).toBeCloseTo(base[2].hours * 0.85, 0);
    expect(w.slice(3)).toEqual(base.slice(3));
  });
  it('ändert nichts, wenn gar keine Daten ankommen', () => expect(adapt(plan(), [], weeks(W2), profile, W2, false).factor).toBe(1));
  it('zählt auch Trainings an einem anderen Tag als geplant', () => {
    const acts = [0, 1, 2, 3, 4, 5].map((i) => act({ id: `a${i}`, date: addDays(start, i) }));
    expect(adapt(plan(), acts, weeks(W2), profile, W2, true).factor).toBe(1);
  });
  it('steigt leicht, wenn alles leichtfällt, aber nie über die Höchststunden', () => {
    const a = adapt(upTo(W3, { status: 'done', feel: 1 }), [], weeks(W3), profile, W3, true);
    expect(a.factor).toBe(1.05);
    expect(Math.max(...adaptWeeks(weeks(W3), a, W3, 6.5).slice(2, 3).map((w) => w.hours))).toBeLessThanOrEqual(6.5);
  });
  it('lässt die Erholungswoche unberührt', () => {
    const t = addDays(start, 21); const base = weeks(t);
    expect(adaptWeeks(base, { factor: 0.7, softUntil: null, notes: [] }, t, 9)[3]).toEqual(base[3]);
  });
});

describe('Härte', () => {
  const today = addDays(W2, 1);
  it('macht Intervalle nach „Zu viel“ für drei Tage locker', () => {
    const l = upTo(today).map((s) => (s.date === W2 ? { ...s, feel: 4 as const } : s));
    const a = adapt(l, [], weeks(today), profile, today, true);
    expect(a.softUntil).toBe(addDays(W2, 3));
    const fixed = l.filter((s) => s.date < today);
    const next = buildSessions(profile, [], none, today, weeks(today), fixed, a.softUntil).filter((s) => ['runq', 'bikeq'].includes(s.slot));
    const near = next.filter((s) => s.date <= a.softUntil!);
    expect(near.length).toBeGreaterThan(0); expect(near.every((s) => s.intensity === 2)).toBe(true);
    expect(next.some((s) => s.date > a.softUntil! && s.intensity > 2)).toBe(true);
  });
  it('erkennt eine viel zu harte Einheit an Puls und Dauer, das eigene Gefühl geht vor', () => {
    const s = { ...plan()[0], minutes: 40, intensity: 2 as const, slot: 'easyrun' as const, status: 'done' as const };
    const hard = act({ seconds: 4500, hr_avg: 165 });
    expect(strain(s, hard, profile)).toBe(2); expect(strain({ ...s, feel: 2 }, hard, profile)).toBe(0);
    expect(strain(s, act({ seconds: 2500, hr_avg: 130 }), profile)).toBe(0);
  });
  it('wertet „Hart“ bei Intervallen als normal', () => {
    const s = { ...plan()[0], intensity: 4 as const, slot: 'runq' as const, status: 'done' as const, feel: 3 as const };
    expect(strain(s, undefined, profile)).toBe(0); expect(strain({ ...s, intensity: 2 }, undefined, profile)).toBe(1);
  });
});

describe('Uhr und Zwift', () => {
  it('schreibt Radintervalle in Watt', () => {
    const steps = buildSteps({ slot: 'bikeq', minutes: 60, step: 1, phase: 'aufbau', raceType: null, level: 'fortgeschritten', ftp: 200, hrMax: 180, variant: 0 });
    expect(workoutText(steps.flatMap((s) => s.work ?? []), 200)).toBe('- 13m 100-140w intensity=warmup\n\n3x\n- 10m 180-194w intensity=interval\n- 3m 100-120w intensity=recovery\n\n- 8m 90-110w intensity=cooldown');
  });
  it('schreibt Läufe in Prozent vom Maximalpuls und kurze Schritte in Sekunden', () => {
    const steps = buildSteps({ slot: 'runq', minutes: 40, step: 1, phase: 'grundlage', raceType: null, level: 'fortgeschritten', ftp: null, hrMax: 180, variant: 0 });
    expect(workoutText(steps.flatMap((s) => s.work ?? []), null)).toContain('4x\n- 20s 75-92% HR intensity=interval\n- 1m 60-76% HR intensity=recovery');
  });
  it('gibt jeder Lauf- und Radeinheit eine Struktur mit passender Dauer', () => {
    const race: Race = { id: 'r', profile_id: 'p', name: 'R', date: '2027-06-20', type: 'half', priority: 'A', location: null, goal: null, km: null, climb: null };
    const all = plan(start, [race]); const sent = all.flatMap((s) => { const e = toEvent(s, 200); return e ? [{ s, e }] : []; });
    expect(new Set(sent.map((x) => x.s.slot))).toEqual(new Set(['longrun', 'longride', 'bikeq', 'runq', 'easyrun', 'brick', 'opener']));
    for (const { s, e } of sent) {
      const work = s.steps.flatMap((x) => x.work ?? []);
      expect(work.length, s.title).toBeGreaterThan(0);
      expect(work.every((w) => w.sec > 0 && (!w.rest || w.rest.sec > 0)), s.title).toBe(true);
      expect(Math.abs(workSeconds(work) / 60 - s.minutes), `${s.title} ${s.date} ${s.minutes}`).toBeLessThanOrEqual(s.slot === 'opener' ? 5 : 2);
      expect(e.description).not.toMatch(/undefined|NaN|- {2}/);
    }
    expect(new Set(sent.map((x) => x.e.external_id)).size).toBe(sent.length);
  });
});
