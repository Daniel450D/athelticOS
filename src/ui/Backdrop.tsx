import { motion, useReducedMotion, useScroll, useTransform } from 'motion/react';

/** Kamerafahrt: Jeder Bereich zeigt einen anderen Ausschnitt desselben Bildes. */
const VIEW: Record<string, { scale: number; x: string; y: string }> = {
  start: { scale: 1.02, x: '0%', y: '0%' }, heute: { scale: 1.06, x: '0%', y: '0%' }, plan: { scale: 1.32, x: '-7%', y: '4%' },
  laufstil: { scale: 1.5, x: '10%', y: '-7%' }, analyse: { scale: 1.42, x: '8%', y: '-5%' }, koerper: { scale: 1.28, x: '-5%', y: '-9%' }, ziele: { scale: 1.6, x: '0%', y: '-2%' },
};

export function Backdrop({ view }: { view: string }) {
  const still = useReducedMotion(); const { scrollY } = useScroll();
  const zoom = useTransform(scrollY, [0, 1400], [1, 1.35]); const shade = useTransform(scrollY, [0, 500], [0, 0.6]);
  return (
    <div className="backdrop" aria-hidden="true">
      <motion.div className="cam" initial={false} animate={still ? undefined : (VIEW[view] ?? VIEW.start)} transition={{ duration: 1.5, ease: [0.22, 0.8, 0.2, 1] }}>
        <motion.div className="cam" style={still ? undefined : { scale: zoom }}><div className="photo" /></motion.div>
      </motion.div>
      <motion.div className="shade" style={{ opacity: shade }} />
    </div>
  );
}
