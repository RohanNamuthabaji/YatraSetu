import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import { AuthProvider } from './lib/auth';
import { ToastProvider } from './components/ui';
import './index.css';
import { APP_NAME, APP_TAGLINE } from './lib/brand';

document.title = `${APP_NAME} — pilgrimage companion`;
const description = document.querySelector('meta[name="description"]');
if (description) description.setAttribute('content', `${APP_NAME} — ${APP_TAGLINE}`);

registerSW({ immediate: true });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <App />
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
