import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { PointerEffects } from './components/PointerEffects';
import { WalkingCat } from './components/CatDecor';
import { initMotion } from './lib/motion';
import './styles.css';

initMotion();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <PointerEffects />
    <WalkingCat />
  </StrictMode>,
);
