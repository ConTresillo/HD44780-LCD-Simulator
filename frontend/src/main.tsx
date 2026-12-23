import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/orbitron';
import '@fontsource-variable/outfit';
import '@fontsource-variable/jetbrains-mono';
import './styles.css';
import { App } from './App';
import { SessionProvider } from './state/app-state';
import { applyTheme, loadTheme } from './themes';

applyTheme(loadTheme());
const AdminPage = lazy(() => import('./admin/AdminPage'));
const admin = location.pathname.replace(/\/$/, '') === '/admin';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SessionProvider>
      {admin ? <Suspense fallback={<p className="page-note">Loading…</p>}><AdminPage /></Suspense> : <App />}
    </SessionProvider>
  </StrictMode>,
);
