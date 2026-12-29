import { Encoder, Profile } from '@garmin/fitsdk';
import { describe, expect, it } from 'vitest';
import { busyDays } from '../src/lib/calendar.ts';
import { readCsv, readFit } from '../src/lib/importers.ts';
import { normalizeActivity, normalizeWeight, sportOf } from '../worker/garmin.ts';

describe('Dateien', () => {
  it('liest eine Zwift-FIT-Datei', async () => {
    const start = new Date(2026, 11, 20, 18, 5, 0);
    const e = new Encoder();
    e.onMesg(Profile.MesgNum.FILE_ID, { type: 'activity', manufacturer: 'zwift', timeCreated: start } as any);
    e.onMesg(Profile.MesgNum.SESSION, { startTime: start, timestamp: start, totalTimerTime: 3605, totalElapsedTime: 3700, totalDistance: 32500, sport: 'cycling', subSport: 'virtualActivity', avgPower: 188, normalizedPower: 201, avgHeartRate: 142, totalAscent: 310 } as any);
    const [a] = await readFit(e.close(), 'x.fit');
    expect(a).toMatchObject({ source: 'zwift', sport: 'bike', start: '2026-12-20T18:05:00', seconds: 3605, meters: 32500, power_norm: 201, hr_avg: 142 });
  });
  it('liest deutsche und englische Garmin-CSV', () => {
    const de = readCsv('Aktivitätstyp,Datum,Favorit,Titel,Distanz,Kalorien,Zeit,Ø Herzfrequenz\nBeckenschwimmen,2026-12-18 19:02:11,false,"Schwimmen, Bad","1.500","412","00:38:12","131"\nLaufen,2026-12-20 09:00:00,false,Lauf,"12,40","890","01:10:05","148"');
    expect(de[0]).toMatchObject({ sport: 'swim', meters: 1500, seconds: 2292, name: 'Schwimmen, Bad' });
    expect(de[1]).toMatchObject({ sport: 'run', meters: 12400, hr_avg: 148 });
    const en = readCsv('Activity Type,Date,Favorite,Title,Distance,Calories,Time,Avg HR\nVirtual Cycling,2026-12-18 19:02:11,false,Zwift - Watopia,31.20,"1,012",01:00:00,140');
    expect(en[0]).toMatchObject({ sport: 'bike', source: 'zwift', meters: 31200, calories: 1012 });
  });
  it('weist fremde CSV ab', () => expect(() => readCsv('a,b\n1,2')).toThrow());
});

describe('Garmin', () => {
  it('ordnet Sportarten zu', () => {
    expect(['lap_swimming', 'virtual_ride', 'indoor_cycling', 'trail_running', 'strength_training', 'motorcycling', 'multi_sport'].map(sportOf))
      .toEqual(['swim', 'bike', 'bike', 'run', 'strength', 'other', 'other']);
  });
  it('erkennt Zwift und verwirft Unbrauchbares', () => {
    expect(normalizeActivity({ activityId: 1, startTimeLocal: '2026-12-01 18:00:00', duration: 3600.4, manufacturer: 'ZWIFT', activityType: { typeKey: 'virtual_ride' } })).toMatchObject({ id: 'g1', source: 'zwift', sport: 'bike', seconds: 3600 });
    expect(normalizeActivity({ activityId: 1 })).toBeNull();
    expect(normalizeWeight({ calendarDate: '2026-12-01', weight: 78450 })).toEqual({ date: '2026-12-01', kg: 78.5 });
  });
});

it('findet belegte Tage im Kalender', async () => {
  const ev = (l: string[]) => ['BEGIN:VEVENT', ...l, 'END:VEVENT'].join('\r\n');
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0',
    ev(['UID:1', 'DTSTART:20270105T170000', 'DTEND:20270105T203000', 'RRULE:FREQ=WEEKLY;COUNT=3', 'EXDATE:20270112T170000', 'SUMMARY:Elternabend']),
    ev(['UID:2', 'DTSTART;VALUE=DATE:20270109', 'DTEND;VALUE=DATE:20270111', 'SUMMARY:Familienfeier']),
    ev(['UID:3', 'DTSTART;VALUE=DATE:20270113', 'DTEND;VALUE=DATE:20270114', 'TRANSP:TRANSPARENT', 'SUMMARY:Geburtstag']),
    ev(['UID:4', 'DTSTART:20270107T090000', 'DTEND:20270107T160000', 'SUMMARY:Büro']),
    'END:VCALENDAR'].join('\r\n');
  expect(await busyDays(ics, '2027-01-01')).toEqual([
    { date: '2027-01-05', label: 'Elternabend' }, { date: '2027-01-09', label: 'Familienfeier' },
    { date: '2027-01-10', label: 'Familienfeier' }, { date: '2027-01-19', label: 'Elternabend' },
  ]);
});
