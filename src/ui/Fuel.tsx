import { useState } from 'react';
import { DISH, type Dish } from '../../shared/dishes.ts';
import type { Fuel, FuelTip } from '../../shared/fuel.ts';
import type { Kitchen, When } from '../../shared/kitchen.ts';
import { call } from '../lib/api.ts';
import { useData } from './kit.tsx';
import creditList from './bildnachweise.json';

export interface Credit { id: string; title: string; author: string; license: string; licenseUrl: string | null; url: string }
export const credits: Credit[] = creditList;
const withPhoto = new Set(credits.map((c) => c.id));

export const DishPhoto = ({ id, className = 'photo-dish' }: { id: string; className?: string }) => (withPhoto.has(id) ? <img className={className} src={`/gerichte/${id}.webp`} alt="" loading="lazy" decoding="async" /> : null);

/** Schreibt in die gemeinsame Küche und übernimmt den neuen Stand. */
export function useKitchen() {
  const { setData, toast } = useData();
  return async (body: unknown): Promise<boolean> => {
    try { const kitchen = await call<Kitchen>('PUT', 'kitchen', body); setData((d) => d && { ...d, kitchen }); return true; }
    catch (e) { toast((e as Error).message); return false; }
  };
}

const Details = ({ d }: { d: Dish }) => <details><summary><span>{d.name}</span><span className="num soft small">{d.protein} g Eiweiß</span></summary><p className="soft small">{d.parts}. Ergibt etwa {d.carbs}&nbsp;g Kohlenhydrate.</p></details>;

function Tip({ t, when, date }: { t: FuelTip; when?: When; date: string }) {
  const { data, today } = useData(); const save = useKitchen(); const [busy, setBusy] = useState(false);
  const week = data.kitchen.weeks.find((w) => w.days[date]); const meal = when && t.dishes ? week?.days[date]?.[when] : undefined; const dish = meal && DISH.get(meal.dish);
  return (
    <div>
      <span className="soft small">{t.title}</span><strong>{t.amount}</strong><p className="soft">{t.ideas}</p>
      {dish && week ? <div className="meal"><DishPhoto key={dish.id} id={dish.id} /><div className="dishes"><Details key={dish.id} d={dish} /></div>
        {date >= today && <button className="btn small-btn" disabled={busy} onClick={async () => { setBusy(true); await save({ week: week.start, swap: { date, when } }); setBusy(false); }}>Anderes Gericht</button>}</div>
        : t.dishes && <ul className="dishes">{t.dishes.map((d) => <li key={d.id}><Details d={d} /></li>)}</ul>}
    </div>
  );
}

export function FuelView({ fuel, date }: { fuel: Fuel; date: string }) {
  return (
    <>
      <div className={`fuel ${fuel.during ? '' : 'two'}`}><Tip t={fuel.before} when="before" date={date} />{fuel.during && <Tip t={fuel.during} date={date} />}<Tip t={fuel.after} when="after" date={date} /></div>
      <p className="small soft">Tippe auf ein Gericht für die Zutaten einer Portion. Alle ohne Weizen und Laktose, meist ohne Fleisch. Bei Fertigprodukten bitte die Zutatenliste prüfen.</p>
    </>
  );
}
