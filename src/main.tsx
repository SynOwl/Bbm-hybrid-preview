import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { AppProvider } from './context/AppContext';
import './index.css';

const renderApp = () => ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode><AppProvider><App /></AppProvider></React.StrictMode>
);

// Vite already fingerprints JS/CSS assets. This no-store version probe makes
// stale GitHub Pages/WebView documents reload once when a newer deployment exists.
const bootWithFreshVersion = async () => {
  try {
    const response = await fetch('./version.json?probe=' + Date.now(), { cache: 'no-store' });
    if (!response.ok) throw new Error('version probe failed');
    const payload = await response.json();
    const remote = String(payload.version || payload.commit || '');
    const local = localStorage.getItem('bbm_web_bundle_version_v1') || '';
    if (local && remote && local !== remote && sessionStorage.getItem('bbm_version_reload_v1') !== remote) {
      sessionStorage.setItem('bbm_version_reload_v1', remote);
      localStorage.setItem('bbm_web_bundle_version_v1', remote);
      window.location.reload();
      return;
    }
    if (remote) localStorage.setItem('bbm_web_bundle_version_v1', remote);
    sessionStorage.removeItem('bbm_version_reload_v1');
  } catch {
    // Offline/older packaged assets still boot; next online launch retries the probe.
  }
  renderApp();
};
void bootWithFreshVersion();
