import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import 'leaflet/dist/leaflet.css';
import './styles/fonts.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/motion.css';
import { AuthProvider } from './auth';
import { AppRoutes } from './App';
import { MotionRoot } from './lib/MotionRoot';
import './styles/srvch.css';
import './styles/depth.css';
import './styles/mobile.css';
import './styles/polish.css';
import { initTheme } from './lib/theme';
import { installPointerEffects } from './lib/effects';

initTheme();
installPointerEffects();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <MotionRoot>
          <AppRoutes />
        </MotionRoot>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
