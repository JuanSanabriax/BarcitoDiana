import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';
import { unregisterAppServiceWorkers } from './utils/pwa.ts';

// Desregistra Service Workers antiguos para evitar pantallas en blanco en preview/desarrollo
try {
  unregisterAppServiceWorkers();
} catch {
  // Nunca bloquear el arranque si la API no está disponible
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <ErrorBoundary>
      <App />
    </ErrorBoundary>,
  );
} else {
  console.error('No se encontró el contenedor #root en index.html');
}
