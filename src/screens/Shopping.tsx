import { useState } from 'react';
import { addDays, fmtDay, fmtLong, monday } from '../../shared/dates.ts';
import { amount, DISH, FOOD, type Food } from '../../shared/dishes.ts';
import { shoppingList, type KitchenWeek, type When } from '../../shared/kitchen.ts';
import { credits, DishPhoto, useKitchen } from '../ui/Fuel.tsx';
import { Big, Card, Count } from '../ui/glass.tsx';
import { I } from '../ui/icons.tsx';
import { Seg, Sheet, useData } from '../ui/kit.tsx';

const meals = (w: KitchenWeek) => Object.entries(w.days).sort(([a], [b]) => a.localeCompare(b));
const span = (w: KitchenWeek) => `${fmtDay(w.start)} bis ${fmtDay(addDays(w.start, 6))}`;

export function ShoppingCard() {
  const { data, today } = useData(); const [open, setOpen] = useState(false);
  const weeks = data.kitchen.weeks.filter((w) => meals(w).length); const mo = monday(today);
  if (!weeks.length) return null;
  // Am Wochenende geht es um die nächste Woche, sonst um die laufende.
  const w = weeks.length > 1 ? weeks[1] : weeks[0];
  const items = shoppingList(w, data.kitchen.persons).flatMap((g) => g.items); const left = items.filter((i) => !i.done).length;
  const dishes = [...new Set(meals(w).flatMap(([, m]) => Object.values(m).map((v) => v!.dish)))];
  return (
    <>
      <Card wide title={w.start === mo ? 'Einkauf für diese Woche' : 'Einkauf für nächste Woche'} pill={span(w)}>
        <Big unit={left ? (left === 1 ? 'Zutat fehlt noch' : 'Zutaten fehlen noch') : 'fehlt, alles eingekauft'}><Count v={left} /></Big>
        <span className="bar"><i style={{ width: `${items.length ? ((items.length - left) / items.length) * 100 : 0}%`, transition: 'width .4s' }} /></span>
        {credits.length > 0 && <div className="strip" aria-hidden="true">{dishes.map((d) => <DishPhoto key={d} id={d} className="thumb" />)}</div>}
        <button className="btn main" onClick={() => setOpen(true)}>Einkaufsliste öffnen</button>
      </Card>
      <ShoppingSheet open={open} onClose={() => setOpen(false)} weeks={weeks} first={w.start} />
    </>
  );
}

function ShoppingSheet({ open, onClose, weeks, first }: { open: boolean; onClose: () => void; weeks: KitchenWeek[]; first: string }) {
  const { data, today } = useData(); const save = useKitchen(); const { persons } = data.kitchen;
  const [pick, setPick] = useState(first); const w = weeks.find((x) => x.start === pick) ?? weeks[weeks.length - 1];
  // Haken erscheinen sofort, der Server bestätigt im Hintergrund.
  const [local, setLocal] = useState<Record<string, boolean>>({});
  const tick = async (f: Food, on: boolean) => {
    const k = `${w.start}:${f}`; setLocal((l) => ({ ...l, [k]: on }));
    await save({ week: w.start, food: f, bought: on }); setLocal(({ [k]: _, ...l }) => l);
  };
  return (
    <Sheet open={open} title="Einkaufsliste" sub={span(w)} onClose={onClose}>
      {weeks.length > 1 && <Seg label="Woche" value={w.start} onChange={setPick} options={weeks.map((x) => [x.start, x.start === monday(today) ? 'Diese Woche' : 'Nächste Woche'])} />}
      <div className="between"><span>Portionen je Gericht</span><span className="stepper"><button className="icon-btn" aria-label="Weniger" disabled={persons <= 1} onClick={() => save({ persons: persons - 1 })}>−</button><b className="num" aria-live="polite">{persons}</b><button className="icon-btn" aria-label="Mehr" disabled={persons >= 8} onClick={() => save({ persons: persons + 1 })}>+</button></span></div>
      {w.stale && <div className="panel stack"><p>Dein Trainingsplan hat sich geändert, seit die Gerichte feststehen.</p><button className="btn" onClick={() => save({ week: w.start, renew: true })}>Gerichte anpassen</button></div>}
      {shoppingList(w, persons).map((g) => <section key={g.aisle}><h3>{g.aisle}</h3><ul className="buy">{g.items.map((i) => { const on = local[`${w.start}:${i.food}`] ?? i.done; return (
        <li key={i.food}><button role="checkbox" aria-checked={on} onClick={() => tick(i.food, !on)}><span className="box">{on && <I n="check" size={16} />}</span><span className="t">{i.food === 'ei' ? 'Eier' : FOOD[i.food][0]}</span><span className="num soft">{i.food === 'ei' || i.food === 'banane' ? amount(i.food, i.grams).split(' ')[0] : amount(i.food, i.grams)}</span></button></li>); })}</ul></section>)}
      <p className="soft small">Gewürze, Kräuter, Öl und Salz stehen nicht auf der Liste.{' '}Die Mengen decken nur die Gerichte rund um das Training ab.</p>
      <section><h3 style={{ marginBottom: 10 }}>Gerichte der Woche</h3><ul className="menu">{meals(w).map(([d, m]) => <li key={d}><span className="small soft">{fmtLong(d)}</span>{(['before', 'after'] as When[]).map((x) => m[x] && <span key={x} className="dish-row"><DishPhoto id={m[x].dish} className="thumb" /><span><span className="small soft">{x === 'before' ? 'Vorher' : 'Nachher'}</span><br />{DISH.get(m[x].dish)?.name}</span></span>)}</li>)}</ul></section>
      {credits.length > 0 && <details className="credits"><summary className="small soft">Bildnachweise</summary><ul>{credits.map((c) => <li key={c.id} className="small soft">{DISH.get(c.id)?.name}: <a href={c.url} target="_blank" rel="noreferrer">{c.title}</a>, {c.author}, {c.licenseUrl ? <a href={c.licenseUrl} target="_blank" rel="noreferrer">{c.license}</a> : c.license}{c.license.startsWith('CC BY') ? ', Ausschnitt' : ''}</li>)}</ul></details>}
    </Sheet>
  );
}
