import { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/space-grotesk';
import { Garden } from './ui/Garden';

const Runner = lazy(async () => {
  await import('./styles.css');
  await import('@fontsource-variable/orbitron');
  await import('@fontsource-variable/jetbrains-mono');
  return { default: (await import('./ui/App')).App };
});
const runner = new URLSearchParams(location.search).get('game') !== 'garden';
createRoot(document.getElementById('root')!).render(
  runner ? <Suspense fallback="Loading arcade…"><Runner /></Suspense> : <Garden />
);
