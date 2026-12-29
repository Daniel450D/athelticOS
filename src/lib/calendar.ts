import { addDays, toMs, weekday } from '../../shared/dates.ts';

export interface BusyDay { date: string; label: string }
interface Span { start: Date; end: Date; allDay: boolean; label: string }

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const at = (day: string, h: number) => { const m = Math.round(h * 60); return new Date(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10), Math.floor(m / 60), m % 60); };

/** Zeitfenster, in denen trainiert wird: [von, bis, ab so vielen belegten Stunden ist der Tag zu] */
const windowFor = (day: string) => (weekday(day) >= 5 ? { from: 8, to: 18, limit: 5 } : { from: 16.5, to: 21, limit: 2.5 });

export async function busyDays(ics: string, today: string, days = 182): Promise<BusyDay[]> {
  const { default: ICAL } = await import('ical.js');
  const root = new ICAL.Component(ICAL.parse(ics));
  for (const tz of root.getAllSubcomponents('vtimezone')) ICAL.TimezoneService.register(tz);
  const until = addDays(today, days);
  const lo = at(today, 0); const hi = at(until, 0);
  const spans: Span[] = [];
  const events = root.getAllSubcomponents('vevent');
  const overrides = new Map<string, any[]>();
  for (const c of events) if (c.hasProperty('recurrence-id')) {
    const uid = String(c.getFirstPropertyValue('uid')); overrides.set(uid, [...(overrides.get(uid) ?? []), c]);
  }
  const push = (item: any, start: any, end: any) => {
    const c = item.component;
    if (c.getFirstPropertyValue('status') === 'CANCELLED' || c.getFirstPropertyValue('transp') === 'TRANSPARENT') return;
    const s = start.toJSDate(); const e = end.toJSDate();
    if (e > lo && s < hi) spans.push({ start: s, end: e, allDay: start.isDate, label: String(item.summary ?? 'Termin').slice(0, 80) });
  };
  for (const c of events) {
    if (c.hasProperty('recurrence-id')) continue;
    try {
      const ev = new ICAL.Event(c);
      for (const o of overrides.get(ev.uid) ?? []) ev.relateException(o);
      if (!ev.isRecurring()) { push(ev, ev.startDate, ev.endDate); continue; }
      const it = ev.iterator();
      for (let n = 0, next = it.next(); next && n < 5000; n++, next = it.next()) {
        if (next.toJSDate() >= hi) break;
        const d = ev.getOccurrenceDetails(next);
        push(d.item, d.startDate, d.endDate);
      }
    } catch { /* einzelner defekter Termin: überspringen */ }
  }
  return daysFromSpans(spans, today, until);
}

export function daysFromSpans(spans: Span[], today: string, until: string): BusyDay[] {
  const out: BusyDay[] = [];
  for (let d = today; toMs(d) < toMs(until); d = addDays(d, 1)) {
    const next = addDays(d, 1);
    const full = spans.find((s) => s.allDay && iso(s.start) < next && iso(s.end) > d);
    if (full) { out.push({ date: d, label: full.label }); continue; }
    const w = windowFor(d); const from = at(d, w.from).getTime(); const to = at(d, w.to).getTime();
    const hits = spans.filter((s) => !s.allDay && s.start.getTime() < to && s.end.getTime() > from)
      .map((s) => ({ a: Math.max(from, s.start.getTime()), b: Math.min(to, s.end.getTime()), label: s.label })).sort((x, y) => x.a - y.a);
    let busy = 0; let end = from;
    for (const h of hits) { busy += Math.max(0, h.b - Math.max(end, h.a)); end = Math.max(end, h.b); }
    if (busy >= w.limit * 3600_000) out.push({ date: d, label: hits.reduce((m, h) => (h.b - h.a > m.b - m.a ? h : m)).label });
  }
  return out;
}
