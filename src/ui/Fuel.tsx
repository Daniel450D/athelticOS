import type { Fuel, FuelTip } from '../../shared/fuel.ts';

const Tip = ({ t }: { t: FuelTip }) => (
  <div>
    <span className="soft small">{t.title}</span><strong>{t.amount}</strong><p className="soft">{t.ideas}</p>
    {t.dishes && <ul className="dishes">{t.dishes.map((d) => (
      <li key={d.name}><details><summary><span>{d.name}</span><span className="num soft small">{d.protein} g Eiweiß</span></summary><p className="soft small">{d.parts}. Ergibt etwa {d.carbs}&nbsp;g Kohlenhydrate.</p></details></li>
    ))}</ul>}
  </div>
);

export const FuelView = ({ fuel }: { fuel: Fuel }) => (
  <>
    <div className={`fuel ${fuel.during ? '' : 'two'}`}><Tip t={fuel.before} />{fuel.during && <Tip t={fuel.during} />}<Tip t={fuel.after} /></div>
    <p className="small soft">Tippe auf ein Gericht für die Zutaten. Alle ohne Weizen und Laktose, meist ohne Fleisch. Portionen und Eiweiß sind Richtwerte, bei Fertigprodukten bitte die Zutatenliste prüfen.</p>
  </>
);
