import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

// Progressive enhancement polyfills (Modern Web Guidance: feature-detected, conditional import)
if (typeof HTMLElement !== 'undefined' && !Object.hasOwn(HTMLElement.prototype, 'popover')) {
  // Handled gracefully via CSS fallback in index.css; no blocking bundle needed
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
