import { describe, expect, it } from 'vitest';
import { EXERCISES, exercisesIn } from '../shared/exercises.ts';
import { buildSteps } from '../shared/workouts.ts';
import { DRAW, dist, LEN, roots, type Limb, type P } from '../src/ui/poses.ts';

const base = { minutes: 40, phase: 'grundlage' as const, raceType: null, ftp: null, hrMax: null, variant: 0 };
describe('Anleitungen', () => {
  it('kennt jede Übung im Athletiktraining', () => {
    const seen = new Set<string>();
    for (const level of ['einstieg', 'fortgeschritten', 'erfahren'] as const) for (const step of [0, 1, 2, 3]) for (const slot of ['strength', 'strength2'] as const)
      for (const s of buildSteps({ ...base, level, step, slot })) { const l = exercisesIn(s.detail); if (s.label !== 'Pause') expect(l.length, s.detail).toBeGreaterThan(0); l.forEach((e) => seen.add(e.id)); }
    expect([...seen].sort()).toEqual(EXERCISES.map((e) => e.id).sort());
    expect(exercisesIn('Liegestütze, Hände erhöht').map((e) => e.id)).toEqual(['liegestuetz-erhoeht']);
    expect(exercisesIn('Locker laufen, 3 × 20 s Renntempo')).toEqual([]);
  });
  it('zeichnet jede Haltung mit erreichbaren Gliedmaßen', () => {
    expect(Object.keys(DRAW).sort()).toEqual(EXERCISES.map((e) => e.id).sort());
    for (const [id, d] of Object.entries(DRAW)) for (const f of d.frames) {
      const p = f.pose; const r = roots(p); const where = `${id}, ${f.label}`;
      expect(Math.abs(dist(p.sh, p.hip) - LEN.torso), `${where}: Rumpf`).toBeLessThan(2.5);
      const ok = (from: P, l: Limb, max: number, n: string) => expect(l.joint ? 0 : dist(from, l.to), `${where}: ${n}`).toBeLessThanOrEqual(max + 0.5);
      ok(r.ns, p.near.arm, 52, 'Arm'); ok(r.fs, p.far.arm, 52, 'Arm hinten'); ok(r.nh, p.near.leg, 81, 'Bein'); ok(r.fh, p.far.leg, 81, 'Bein hinten');
    }
  });
});
