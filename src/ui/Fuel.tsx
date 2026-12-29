import type { Fuel, FuelTip } from '../../shared/fuel.ts';
const Tip = ({ t }: { t: FuelTip }) => <div><span className="soft small">{t.title}</span><strong>{t.amount}</strong><p className="soft">{t.ideas}</p></div>;
export const FuelView = ({ fuel }: { fuel: Fuel }) => <div className={`fuel ${fuel.during ? '' : 'two'}`}><Tip t={fuel.before} />{fuel.during && <Tip t={fuel.during} />}<Tip t={fuel.after} /></div>;
