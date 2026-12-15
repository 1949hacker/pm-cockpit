import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { AppProvider } from './lib/store';
import App from './App';

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppProvider>
      <App />
    </AppProvider>
  </React.StrictMode>
);
