import '@fontsource-variable/archivo/wdth.css';
import './styles.css';
import { MotionConfig } from 'motion/react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';

createRoot(document.getElementById('root')!).render(
  <MotionConfig reducedMotion="user" transition={{ type: 'spring', stiffness: 260, damping: 32 }}><App /></MotionConfig>,
);
if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('/sw.js').catch(() => {});
