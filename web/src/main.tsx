import React from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { TvView } from './routes/TvView.js';
import { PlayView } from './routes/PlayView.js';

const App: React.FC = () => {
  const path = window.location.pathname;
  const params = new URLSearchParams(window.location.search);

  if (path.startsWith('/tv')) {
    return <TvView />;
  }
  if (path.startsWith('/play') || params.has('room')) {
    return <PlayView />;
  }

  return (
    <div className="tv-pairing">
      <h1 className="brand-logo" style={{ fontSize: '3.2rem', margin: 0 }}>
        Rune Masters
      </h1>
      <p className="muted" style={{ maxWidth: 460 }}>
        AI-driven couch co-op D&amp;D dungeon crawler. Open the shared TV screen on your smart TV
        or computer, then scan the QR code from your phones to join.
      </p>
      <div style={{ display: 'flex', gap: 12 }}>
        <a href="/tv">
          <button className="gold">Open TV Screen (/tv)</button>
        </a>
        <a href="/play">
          <button className="primary">Join on Phone (/play)</button>
        </a>
      </div>
    </div>
  );
};

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
}
