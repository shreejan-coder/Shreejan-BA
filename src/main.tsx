import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    try {
      const key = 'drn_preload_reload_once';
      if (!window.sessionStorage.getItem(key)) {
        window.sessionStorage.setItem(key, '1');
        event.preventDefault();
        window.location.reload();
      }
    } catch {
      // Ignore storage errors inside restricted iframes
    }
  });

  if ('serviceWorker' in navigator) {
    try {
      if (import.meta.env.PROD) {
        registerSW({
          immediate: true,
          onRegisterError(err) {
            console.warn('[PWA] Service worker registration skipped:', err);
          },
        });
      } else {
        // Proactively unregister any previously installed dev-mode service worker
        // so AI Studio preview always serves fresh ES modules after code changes.
        void navigator.serviceWorker
          .getRegistrations()
          .then(async (registrations) => {
            if (registrations.length === 0) return;
            const hadController = Boolean(navigator.serviceWorker.controller);
            await Promise.all(
              registrations.map((reg) => reg.unregister().catch(() => false))
            );
            if ('caches' in window) {
              const keys = await window.caches.keys().catch(() => []);
              await Promise.all(
                keys.map((key) => window.caches.delete(key).catch(() => false))
              );
            }
            try {
              const reloadKey = 'drn_dev_sw_cleaned';
              if (hadController && !window.sessionStorage.getItem(reloadKey)) {
                window.sessionStorage.setItem(reloadKey, '1');
                window.location.reload();
              }
            } catch {
              // Ignore sessionStorage restrictions in sandboxed iframes
            }
          })
          .catch(() => {
            // Ignore serviceWorker restrictions inside sandboxed iframes
          });
      }
    } catch {
      // Ignore SecurityError when serviceWorker is blocked inside iframes
    }
  }
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  );
}
