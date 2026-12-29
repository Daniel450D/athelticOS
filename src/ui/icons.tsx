import type { Sport } from '../../shared/types.ts';

const S = ({ d, size = 24, w = 2 }: { d: string; size?: number; w?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);
const SPORT: Record<Sport, string> = {
  swim: 'M2 19c2 0 2-1.4 4-1.4S8 19 10 19s2-1.4 4-1.4S16 19 18 19s2-1.4 4-1.4M4 14l6-4-3-3 5-2 5 8M18.5 9.5a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6',
  bike: 'M5.5 20a3.7 3.7 0 1 0 0-7.4 3.7 3.7 0 0 0 0 7.4M18.5 20a3.7 3.7 0 1 0 0-7.4 3.7 3.7 0 0 0 0 7.4M5.5 16.3 9 9h6l3.5 7.3M9 9l3.5 7.3L15 9M14 5h2.5L18 9M7.5 6.5h3',
  run: 'M14.5 5.4a1.7 1.7 0 1 0 0-3.4 1.7 1.7 0 0 0 0 3.4M6 10l3-2.5 4 .5-2.5 5.5L14 16l-.5 6M10.5 13.5 8.5 17 4 18M13 8l2 3 4 .5',
  strength: 'M4 4h16M8 4v5M16 4v5M8 9a4 4 0 0 0 8 0M12 13v4M12 17l-3 5M12 17l3 5',
  other: 'M12 3v18M3 12h18',
};
export const SportIcon = ({ sport, size }: { sport: Sport; size?: number }) => <S d={SPORT[sport]} size={size} w={1.8} />;
export const Flag = ({ size }: { size?: number }) => <S d="M5 22V3M5 4h13l-3 4.5L18 13H5" size={size} />;
export const Icon = {
  today: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
  plan: 'M2 17c3 0 3-5 6-5s2 3 4 3 3-9 6-9 2 6 4 6',
  chart: 'M5 20v-6M12 20V4M19 20v-9',
  body: 'M4 5h16v15H4zM8 9.5a5.5 5.5 0 0 1 8 0l-3 2.5h-2z',
  goal: 'M5 22V3M5 4h13l-3 4.5L18 13H5',
  gear: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 9.5v-5M8 19.5v-5',
  camera: 'M3 8h4l2-3h6l2 3h4v12H3zM12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7',
  close: 'M6 6l12 12M18 6 6 18', plus: 'M12 5v14M5 12h14', check: 'M5 13l4.5 4.5L19 7', down: 'M6 9l6 6 6-6', swap: 'M7 4 3 8l4 4M3 8h14M17 12l4 4-4 4M21 16H7', trash: 'M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13',
} as const;
export const I = ({ n, size }: { n: keyof typeof Icon; size?: number }) => <S d={Icon[n]} size={size} />;
