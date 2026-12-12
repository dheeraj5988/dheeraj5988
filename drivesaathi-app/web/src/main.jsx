import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, HashRouter } from 'react-router-dom';
import { AuthProvider } from './auth.jsx';
import App from './App.jsx';
import './styles.css';

// eslint-disable-next-line no-undef
const IS_DEMO = __DEMO__;

function render() {
  // The offline demo is opened as a file (file:// or content://), where only #/hash routes work.
  const Router = IS_DEMO ? HashRouter : BrowserRouter;
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <Router>
        <AuthProvider>
          <App />
        </AuthProvider>
      </Router>
    </StrictMode>,
  );
}

if (IS_DEMO) {
  import('./demo/boot.js')
    .then((m) => m.startDemo())
    .then(render)
    .catch((e) => {
      document.getElementById('root').innerHTML =
        '<div style="padding:24px;font-family:sans-serif"><h2>डेमो शुरू नहीं हो पाया</h2><p>कृपया यह फ़ाइल Google Chrome में खोलें।</p><pre style="white-space:pre-wrap;font-size:12px;color:#888"></pre></div>';
      document.querySelector('#root pre').textContent = String(e && (e.stack || e.message || e));
    });
} else {
  render();
  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
  }
}
