import React from 'react';
import { createRoot } from 'react-dom/client';
import WebApp from './App';
import './design.css';
createRoot(document.getElementById('root')!).render(<React.StrictMode><WebApp/></React.StrictMode>);
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => { void navigator.serviceWorker.register('/sw.js').catch(() => {}); });
}
import { installViewport } from './viewport';
installViewport();
