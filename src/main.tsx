import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { PointerEffects } from './components/PointerEffects';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <PointerEffects />
  </StrictMode>,
);
