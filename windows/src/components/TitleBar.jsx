import React from 'react';
import { Minus, Square, Copy, X, PictureInPicture2 } from 'lucide-react';

const NAV_ITEMS = [
  { id: 'home', label: 'Home' },
  { id: 'downloads', label: 'Downloads' },
  { id: 'history', label: 'History' },
  { id: 'settings', label: 'Settings' },
];

export default function TitleBar({ activeTab, onNavigate, activeCount, isMaximized }) {
  return (
    <header className="titlebar">
      <div className="brand-cluster">
        <img src="./logo.png" alt="CRABBIQ" className="brand-logo" />
        <span className="brand-title">CRABBIQ</span>
      </div>

      <nav className="nav-pills" aria-label="Main navigation">
        {NAV_ITEMS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`nav-pill ${activeTab === item.id ? 'active' : ''}`}
            onClick={() => onNavigate(item.id)}
          >
            <span>{item.label}</span>
            {item.id === 'downloads' && activeCount > 0 && (
              <span className="nav-badge">{activeCount}</span>
            )}
          </button>
        ))}
      </nav>

      <div className="window-controls">
        <button
          type="button"
          className="win-btn popup-toggle-btn"
          title="Toggle Quick Popup"
          onClick={() => window.crabbiq.togglePopup()}
        >
          <PictureInPicture2 size={15} />
          <span>Popup</span>
        </button>
        <button
          type="button"
          className="win-btn"
          title="Minimize"
          onClick={() => window.crabbiq.minimize()}
        >
          <Minus size={15} />
        </button>
        <button
          type="button"
          className="win-btn"
          title={isMaximized ? 'Restore' : 'Maximize'}
          onClick={() => window.crabbiq.maximizeToggle()}
        >
          {isMaximized ? <Copy size={13} /> : <Square size={13} />}
        </button>
        <button
          type="button"
          className="win-btn close"
          title="Close"
          onClick={() => window.crabbiq.closeWindow()}
        >
          <X size={15} />
        </button>
      </div>
    </header>
  );
}
