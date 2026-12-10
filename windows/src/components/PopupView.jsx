import React, { useState, useEffect } from 'react';
import {
  Pin,
  PinOff,
  Minus,
  X,
  ClipboardPaste,
  ArrowRight,
  Loader2,
  ExternalLink,
  Download,
  Pause,
  Play,
  FolderOpen,
  Film,
} from 'lucide-react';
import { formatBytes, formatSpeed } from '../utils/format';

export default function PopupView({ settings }) {
  const [url, setUrl] = useState('');
  const [pinned, setPinned] = useState(Boolean(settings?.popupAlwaysOnTop));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [mediaInfo, setMediaInfo] = useState(null);
  const [tab, setTab] = useState('video');
  const [selectedOpt, setSelectedOpt] = useState(null);
  const [activeDl, setActiveDl] = useState(null);

  useEffect(() => {
    window.crabbiq.getPopupPinned().then(setPinned);
    const unsubPrefill = window.crabbiq.onPopupPrefill((prefill) => {
      if (prefill) {
        setUrl(prefill);
        setError('');
      }
    });
    const unsubDl = window.crabbiq.onDownloadUpdated((item) => {
      setActiveDl((prev) => {
        if (prev && prev.id === item.id) return item;
        return prev;
      });
    });
    return () => {
      unsubPrefill();
      unsubDl();
    };
  }, []);

  useEffect(() => {
    if (mediaInfo && activeDl) {
      window.crabbiq.resizePopup(520);
    } else if (mediaInfo) {
      window.crabbiq.resizePopup(490);
    } else if (activeDl) {
      window.crabbiq.resizePopup(360);
    } else {
      window.crabbiq.resizePopup(270);
    }
  }, [mediaInfo, activeDl]);

  const togglePin = async () => {
    const next = await window.crabbiq.setPopupPinned(!pinned);
    setPinned(next);
  };

  const handlePaste = async () => {
    const text = await window.crabbiq.readClipboard();
    if (text) {
      setUrl(text);
      setError('');
    }
  };

  const handleFetch = async () => {
    const clean = url.trim();
    if (!clean) return;
    setLoading(true);
    setError('');
    setMediaInfo(null);
    try {
      const info = await window.crabbiq.extractMedia(clean);
      setMediaInfo(info);
      if (info.videoFormats?.length) {
        setTab('video');
        setSelectedOpt(info.videoFormats[0]);
      } else if (info.audioFormats?.length) {
        setTab('audio');
        setSelectedOpt(info.audioFormats[0]);
      } else if (info.moreFormats?.length) {
        setTab('more');
        setSelectedOpt(info.moreFormats[0]);
      }
    } catch (e) {
      setError(e.message || 'Failed to extract media.');
    } finally {
      setLoading(false);
    }
  };

  const handleDownload = async () => {
    if (!mediaInfo || !selectedOpt) return;
    const item = await window.crabbiq.startDownload({
      url: mediaInfo.url,
      title: mediaInfo.title,
      source: mediaInfo.source,
      thumbnail: mediaInfo.thumbnail,
      duration: mediaInfo.duration,
      formatId: selectedOpt.formatId,
      format: selectedOpt.ext,
      rawExt: selectedOpt.rawExt,
      quality: selectedOpt.label,
      sizeBytes: selectedOpt.sizeBytes,
      isAudioOnly: selectedOpt.isAudioOnly,
      isDirect: selectedOpt.isDirect || mediaInfo.isDirect,
      convertToAudio: selectedOpt.convertToAudio || null,
    });
    setActiveDl(item);
  };

  const currentList = mediaInfo
    ? tab === 'video'
      ? mediaInfo.videoFormats
      : tab === 'audio'
      ? mediaInfo.audioFormats
      : mediaInfo.moreFormats
    : [];

  const pct =
    activeDl && activeDl.totalBytes > 0
      ? Math.min(100, Math.round((activeDl.downloadedBytes / activeDl.totalBytes) * 100))
      : null;

  return (
    <div className="popup-shell">
      <div className="popup-card">
        <div className="popup-header">
          <div className="brand-cluster">
            <img src="./logo.png" alt="CRABBIQ" style={{ width: 22, height: 22, objectFit: 'contain' }} />
            <span style={{ fontSize: 15, fontWeight: 800 }}>CRABBIQ</span>
            {pinned && (
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  color: 'var(--accent)',
                  background: 'var(--accent-soft)',
                  padding: '2px 7px',
                  borderRadius: 999,
                }}
              >
                PINNED
              </span>
            )}
          </div>

          <div className="popup-header-actions">
            <button
              type="button"
              className={`win-btn pin-btn ${pinned ? 'pinned' : ''}`}
              title={pinned ? 'Unpin from top' : 'Pin above other windows'}
              onClick={togglePin}
            >
              {pinned ? <Pin size={14} /> : <PinOff size={14} />}
            </button>
            <button
              type="button"
              className="win-btn"
              title="Minimize"
              onClick={() => window.crabbiq.minimize()}
            >
              <Minus size={14} />
            </button>
            <button
              type="button"
              className="win-btn close"
              title="Close popup"
              onClick={() => window.crabbiq.closeWindow()}
            >
              <X size={14} />
            </button>
          </div>
        </div>

        <div className="url-bar" style={{ padding: '4px 4px 4px 12px', borderRadius: 12 }}>
          <input
            type="text"
            className="url-input"
            placeholder="Paste link here..."
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleFetch()}
          />
          {url && (
            <button type="button" className="icon-btn" style={{ width: 28, height: 28 }} onClick={() => setUrl('')}>
              <X size={13} />
            </button>
          )}
          <button type="button" className="icon-btn" style={{ width: 30, height: 30 }} title="Paste Link" onClick={handlePaste}>
            <ClipboardPaste size={14} />
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            type="button"
            className="btn-secondary"
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={handlePaste}
          >
            <ClipboardPaste size={14} />
            <span>Paste Link</span>
          </button>

          <button
            type="button"
            className="btn-primary btn-animated"
            style={{ flex: 1.4, padding: '9px 14px' }}
            disabled={!url.trim() || loading}
            onClick={handleFetch}
          >
            {loading ? <Loader2 size={15} className="spin" /> : <ArrowRight size={15} className="btn-arrow" />}
            <span>{loading ? 'Fetching...' : 'Fetch'}</span>
          </button>
        </div>

        {error && (
          <div style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 600 }}>{error}</div>
        )}

        {/* Extracted Media & Format Selector INSIDE Popup */}
        {mediaInfo && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flex: 1, minHeight: 0 }}>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              {mediaInfo.thumbnail ? (
                <img
                  src={mediaInfo.thumbnail}
                  alt=""
                  style={{ width: 64, height: 42, borderRadius: 8, objectFit: 'cover', flexShrink: 0 }}
                />
              ) : (
                <div style={{ width: 64, height: 42, borderRadius: 8, background: 'var(--surface)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Film size={16} />
                </div>
              )}
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: 13, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {mediaInfo.title}
                </div>
                <div style={{ fontSize: 11, color: 'var(--accent)', fontWeight: 600 }}>{mediaInfo.source}</div>
              </div>
            </div>

            <div className="tab-row">
              {['video', 'audio', 'more'].map((t) => (
                <button
                  key={t}
                  type="button"
                  className={`tab-btn ${tab === t ? 'active' : ''}`}
                  onClick={() => {
                    setTab(t);
                    const arr = t === 'video' ? mediaInfo.videoFormats : t === 'audio' ? mediaInfo.audioFormats : mediaInfo.moreFormats;
                    if (arr?.[0]) setSelectedOpt(arr[0]);
                  }}
                >
                  {t.charAt(0).toUpperCase() + t.slice(1)}
                </button>
              ))}
            </div>

            <div className="format-list" style={{ maxHeight: 115 }}>
              {currentList.map((opt) => (
                <div
                  key={opt.id}
                  className={`format-row ${selectedOpt?.id === opt.id ? 'selected' : ''}`}
                  style={{ padding: '6px 10px', fontSize: 12 }}
                  onClick={() => setSelectedOpt(opt)}
                >
                  <div className="format-left">
                    <span className="radio-dot" />
                    <span>{opt.label}</span>
                    <span style={{ color: 'var(--text-muted)', fontSize: 10 }}>{opt.ext}</span>
                  </div>
                  <span style={{ color: 'var(--text-muted)', fontSize: 11 }}>
                    {opt.sizeBytes ? formatBytes(opt.sizeBytes) : '—'}
                  </span>
                </div>
              ))}
            </div>

            <button
              type="button"
              className="btn-primary btn-animated"
              style={{ width: '100%', padding: '9px 14px' }}
              disabled={!selectedOpt}
              onClick={handleDownload}
            >
              <Download size={15} />
              <span>Download {selectedOpt ? `(${selectedOpt.label})` : ''}</span>
            </button>
          </div>
        )}

        {/* Live Progress Bar INSIDE Popup */}
        {activeDl && (
          <div style={{ background: 'var(--surface)', borderRadius: 12, padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
              <span style={{ fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 220 }}>
                {activeDl.fileName}
              </span>
              <span style={{ fontWeight: 700, color: 'var(--accent)' }}>
                {activeDl.status === 'completed' ? '100%' : pct !== null ? `${pct}%` : activeDl.status}
              </span>
            </div>
            <div className="progress-track" style={{ height: 5 }}>
              {activeDl.status === 'downloading' && pct === null ? (
                <div className="progress-fill indeterminate" />
              ) : (
                <div className="progress-fill" style={{ width: `${activeDl.status === 'completed' ? 100 : pct || 0}%` }} />
              )}
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11, color: 'var(--text-muted)' }}>
              <span>
                {formatBytes(activeDl.downloadedBytes)}
                {activeDl.status === 'downloading' ? ` • ${formatSpeed(activeDl.speedBytesPerSec)}` : ''}
              </span>
              <div style={{ display: 'flex', gap: 4 }}>
                {activeDl.status === 'downloading' && (
                  <button type="button" className="icon-btn" style={{ width: 24, height: 24 }} onClick={() => window.crabbiq.pauseDownload(activeDl.id)}>
                    <Pause size={12} />
                  </button>
                )}
                {activeDl.status === 'paused' && (
                  <button type="button" className="icon-btn" style={{ width: 24, height: 24 }} onClick={() => window.crabbiq.resumeDownload(activeDl.id)}>
                    <Play size={12} />
                  </button>
                )}
                <button type="button" className="icon-btn" style={{ width: 24, height: 24 }} onClick={() => window.crabbiq.openFolder(activeDl.filePath)}>
                  <FolderOpen size={12} />
                </button>
              </div>
            </div>
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button
            type="button"
            style={{ border: 'none', background: 'transparent', color: 'var(--accent)', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11 }}
            onClick={() => window.crabbiq.openInMain(url.trim())}
          >
            <span>Open Main App</span>
            <ExternalLink size={11} />
          </button>
        </div>
      </div>
    </div>
  );
}
