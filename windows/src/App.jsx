import React, { useState, useEffect, useCallback } from 'react';
import TitleBar from './components/TitleBar';
import HomeView from './components/HomeView';
import DownloadsView from './components/DownloadsView';
import HistoryView from './components/HistoryView';
import SettingsView from './components/SettingsView';
import PopupView from './components/PopupView';

export default function App() {
  const isPopup = window.location.hash.startsWith('#/popup');

  const [activeTab, setActiveTab] = useState('home');
  const [isMaximized, setIsMaximized] = useState(false);
  const [appInfo, setAppInfo] = useState(null);
  const [settings, setSettings] = useState({
    theme: 'light',
    accentColor: '#ED1218',
    downloadDir: '',
    defaultVideoFormat: 'mp4',
    defaultAudioFormat: 'mp3',
    preferredQuality: 'best',
    askBeforeDownloading: false,
    maxSimultaneousDownloads: 3,
    autoRetry: true,
    organizeByFileType: false,
    existingFileHandling: 'rename',
    speedLimitKbps: 0,
    perDownloadSpeedLimitKbps: 0,
    startWithWindows: false,
    minimizeToTray: true,
    clipboardDetection: true,
    notificationCooldownSec: 15,
    popupAlwaysOnTop: true,
    showDownloadPopup: true,
    popupPosition: 'bottom-right',
  });

  const [downloads, setDownloads] = useState([]);
  const [urlInput, setUrlInput] = useState('');
  const [mediaInfo, setMediaInfo] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const applyTheme = useCallback((s) => {
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const effective = s.theme === 'system' ? (prefersDark ? 'dark' : 'light') : s.theme;
    document.documentElement.setAttribute('data-theme', effective || 'light');
    const accent = s.accentColor || '#ED1218';
    document.documentElement.style.setProperty('--accent', accent);
    // Compute soft alpha tint
    if (/^#[0-9a-fA-F]{6}$/.test(accent)) {
      const r = parseInt(accent.slice(1, 3), 16);
      const g = parseInt(accent.slice(3, 5), 16);
      const b = parseInt(accent.slice(5, 7), 16);
      document.documentElement.style.setProperty('--accent-soft', `rgba(${r}, ${g}, ${b}, 0.11)`);
    }
  }, []);

  const refreshDownloads = useCallback(async () => {
    const list = await window.crabbiq.listDownloads();
    setDownloads(list);
  }, []);

  const handleFetch = useCallback(async (targetUrl) => {
    const clean = (targetUrl || '').trim();
    if (!clean) return;
    setLoading(true);
    setError('');
    try {
      const info = await window.crabbiq.extractMedia(clean);
      setMediaInfo(info);
    } catch (err) {
      setMediaInfo(null);
      setError(err.message || 'Could not extract media from this URL.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isPopup) {
      document.body.classList.add('main-body');
    }
    window.crabbiq.getAppInfo().then(setAppInfo);
    window.crabbiq.getSettings().then((s) => {
      setSettings(s);
      applyTheme(s);
    });
    refreshDownloads();

    const unsubDl = window.crabbiq.onDownloadUpdated((updatedItem) => {
      setDownloads((prev) => {
        const idx = prev.findIndex((d) => d.id === updatedItem.id);
        if (idx === -1) return [updatedItem, ...prev];
        const next = [...prev];
        next[idx] = updatedItem;
        return next;
      });
    });

    const unsubSettings = window.crabbiq.onSettingsUpdated((s) => {
      setSettings(s);
      applyTheme(s);
    });

    const unsubNav = window.crabbiq.onNavigate((tab) => {
      setActiveTab(tab);
    });

    const unsubOpenUrl = window.crabbiq.onOpenUrl((incomingUrl) => {
      setActiveTab('home');
      setUrlInput(incomingUrl);
      handleFetch(incomingUrl);
    });

    const unsubMax = window.crabbiq.onMaximizedChanged(setIsMaximized);

    return () => {
      unsubDl();
      unsubSettings();
      unsubNav();
      unsubOpenUrl();
      unsubMax();
    };
  }, [isPopup, applyTheme, refreshDownloads, handleFetch]);

  if (isPopup) {
    return <PopupView settings={settings} />;
  }

  const activeDownloads = downloads.filter((d) => d.status === 'downloading' || d.status === 'queued');
  const latestDownload = downloads[0] || null;

  const handleStartDownload = async (payload) => {
    await window.crabbiq.startDownload(payload);
    refreshDownloads();
  };

  const handleUpdateSettings = async (patch) => {
    const updated = await window.crabbiq.updateSettings(patch);
    setSettings(updated);
    applyTheme(updated);
  };

  return (
    <div className="app-shell">
      {!isPopup && (
        <div className="splash-overlay">
          <img src="./logo.png" alt="CRABBIQ" className="splash-logo" />
          <div style={{ fontSize: 20, fontWeight: 800, letterSpacing: '-0.02em' }}>CRABBIQ</div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600 }}>Narotech India</div>
        </div>
      )}
      <TitleBar
        activeTab={activeTab}
        onNavigate={setActiveTab}
        activeCount={activeDownloads.length}
        isMaximized={isMaximized}
      />

      <main className="main-content">
        {activeTab === 'home' && (
          <HomeView
            urlInput={urlInput}
            setUrlInput={setUrlInput}
            mediaInfo={mediaInfo}
            loading={loading}
            error={error}
            onFetch={handleFetch}
            onStartDownload={handleStartDownload}
            latestDownload={latestDownload}
            onNavigateDownloads={() => setActiveTab('downloads')}
          />
        )}
        {activeTab === 'downloads' && (
          <DownloadsView downloads={downloads} onRefresh={refreshDownloads} />
        )}
        {activeTab === 'history' && (
          <HistoryView downloads={downloads} onRefresh={refreshDownloads} />
        )}
        {activeTab === 'settings' && (
          <SettingsView settings={settings} appInfo={appInfo} onUpdate={handleUpdateSettings} />
        )}
      </main>
    </div>
  );
}
