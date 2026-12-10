import React, { useState, useEffect } from 'react';
import {
  Link2,
  ClipboardPaste,
  X,
  ArrowRight,
  Loader2,
  Download,
  Film,
  Music,
  Layers,
  Pause,
  Play,
  FolderOpen,
  Eye,
  EyeOff,
} from 'lucide-react';
import { formatBytes, formatDuration, formatSpeed } from '../utils/format';

export default function HomeView({
  urlInput,
  setUrlInput,
  mediaInfo,
  loading,
  error,
  onFetch,
  onStartDownload,
  latestDownload,
  onNavigateDownloads,
}) {
  const [showPreviewCard, setShowPreviewCard] = useState(true);
  const [optionTab, setOptionTab] = useState('video');
  const [selectedOption, setSelectedOption] = useState(null);

  useEffect(() => {
    if (!mediaInfo) {
      setSelectedOption(null);
      return;
    }
    const v = mediaInfo.videoFormats || [];
    const a = mediaInfo.audioFormats || [];
    const m = mediaInfo.moreFormats || [];
    if (v.length > 0) {
      setOptionTab('video');
      setSelectedOption(v[0]);
    } else if (a.length > 0) {
      setOptionTab('audio');
      setSelectedOption(a[0]);
    } else if (m.length > 0) {
      setOptionTab('more');
      setSelectedOption(m[0]);
    } else {
      setSelectedOption(null);
    }
  }, [mediaInfo]);

  const handlePaste = async () => {
    const text = await window.crabbiq.readClipboard();
    if (text) setUrlInput(text);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && urlInput.trim() && !loading) {
      onFetch(urlInput);
    }
  };

  const currentList = mediaInfo
    ? optionTab === 'video'
      ? mediaInfo.videoFormats
      : optionTab === 'audio'
      ? mediaInfo.audioFormats
      : mediaInfo.moreFormats
    : [];

  const handleDownloadClick = () => {
    if (!mediaInfo || !selectedOption) return;
    onStartDownload({
      url: mediaInfo.url,
      title: mediaInfo.title,
      source: mediaInfo.source,
      thumbnail: mediaInfo.thumbnail,
      duration: mediaInfo.duration,
      formatId: selectedOption.formatId,
      format: selectedOption.ext,
      rawExt: selectedOption.rawExt,
      quality: selectedOption.label,
      sizeBytes: selectedOption.sizeBytes,
      isAudioOnly: selectedOption.isAudioOnly,
      isDirect: selectedOption.isDirect || mediaInfo.isDirect,
      convertToAudio: selectedOption.convertToAudio || null,
    });
  };

  const pct =
    latestDownload && latestDownload.totalBytes > 0
      ? Math.min(100, Math.round((latestDownload.downloadedBytes / latestDownload.totalBytes) * 100))
      : null;

  return (
    <div className="home-stage">
      {/* Full-Bleed Preview Background + Depth of Field + Vignette */}
      <div className="home-bg-layer">
        {mediaInfo?.thumbnail ? (
          <img src={mediaInfo.thumbnail} alt="" className="home-bg-image" />
        ) : (
          <img src="./logo.png" alt="" className="home-bg-image home-bg-logo-default" />
        )}
        <div className="home-vignette" />
      </div>

      <div className="home-foreground">
        <div className="home-grid">
          {/* LEFT SECTION */}
          <section className="home-left">
            <h1 className="hero-title">
              One Link.
              <br />
              Everything You Need.
              <br />
              <span className="accent">Download It.</span>
            </h1>
            <p className="hero-subtitle">
              The all-in-one downloader for videos, audio, images and files from your favourite platforms.
            </p>

            <div className="url-bar">
              <Link2 size={18} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
              <input
                type="text"
                className="url-input"
                placeholder="Paste your link here..."
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                onKeyDown={handleKeyDown}
                aria-label="Download URL"
              />
              {urlInput && (
                <button type="button" className="icon-btn" title="Clear link" onClick={() => setUrlInput('')}>
                  <X size={15} />
                </button>
              )}
              <button type="button" className="icon-btn" title="Paste from clipboard" onClick={handlePaste}>
                <ClipboardPaste size={16} />
              </button>
              <button
                type="button"
                className="btn-primary btn-animated"
                style={{ borderRadius: 999, padding: '11px 22px' }}
                disabled={!urlInput.trim() || loading}
                onClick={() => onFetch(urlInput)}
              >
                {loading ? (
                  <>
                    <Loader2 size={16} className="spin" />
                    <span>Fetching</span>
                  </>
                ) : (
                  <>
                    <span>Fetch</span>
                    <ArrowRight size={16} className="btn-arrow" />
                  </>
                )}
              </button>
            </div>

            {error && <div className="error-banner">{error}</div>}

            {/* Compact Preview Card + Toggle Preview Button */}
            {mediaInfo && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <button
                    type="button"
                    className="btn-secondary btn-animated"
                    onClick={() => setShowPreviewCard((v) => !v)}
                  >
                    {showPreviewCard ? <EyeOff size={14} /> : <Eye size={14} />}
                    <span>{showPreviewCard ? 'Hide Preview' : 'Show Preview'}</span>
                  </button>
                  <span className="source-tag">{mediaInfo.source || 'Web'}</span>
                  {formatDuration(mediaInfo.duration) && (
                    <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-muted)' }}>
                      {formatDuration(mediaInfo.duration)}
                    </span>
                  )}
                </div>

                {showPreviewCard && (
                  <div
                    style={{
                      display: 'flex',
                      gap: 14,
                      alignItems: 'center',
                      background: 'var(--surface-elevated)',
                      border: '1px solid var(--border)',
                      borderRadius: 16,
                      padding: 12,
                      boxShadow: 'var(--shadow-sm)',
                    }}
                  >
                    {mediaInfo.thumbnail ? (
                      <img
                        src={mediaInfo.thumbnail}
                        alt={mediaInfo.title}
                        style={{ width: 120, height: 72, borderRadius: 10, objectFit: 'cover', flexShrink: 0 }}
                      />
                    ) : (
                      <div style={{ width: 120, height: 72, borderRadius: 10, background: 'var(--surface)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <Film size={24} style={{ color: 'var(--text-muted)' }} />
                      </div>
                    )}
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: 15, fontWeight: 700, lineHeight: 1.3, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                        {mediaInfo.title}
                      </div>
                      {selectedOption && (
                        <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                          {selectedOption.label} • {selectedOption.ext}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* RIGHT SECTION: Big Download Box */}
          <section
            className="preview-stage"
            style={{
              flexDirection: 'column',
              padding: 24,
              gap: 16,
              minHeight: 440,
            }}
          >
            {!mediaInfo ? (
              <div className="preview-empty">
                <img
                  src="./logo.png"
                  alt="CRABBIQ"
                  style={{ width: 58, height: 58, objectFit: 'contain', opacity: 0.9 }}
                />
                <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--text)' }}>
                  {loading ? 'Extracting media formats...' : 'Download Options'}
                </div>
                <div style={{ fontSize: 13, maxWidth: 280 }}>
                  {loading
                    ? 'Fetching real streams, resolutions, and sizes.'
                    : 'Paste any video, audio, or direct file URL on the left and click Fetch to choose quality here.'}
                </div>
              </div>
            ) : (
              <>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: 18, fontWeight: 800 }}>Download Options</span>
                  <span className="source-tag">{mediaInfo.source || 'Web'}</span>
                </div>

                <div className="tab-row">
                  <button
                    type="button"
                    className={`tab-btn ${optionTab === 'video' ? 'active' : ''}`}
                    onClick={() => {
                      setOptionTab('video');
                      if (mediaInfo?.videoFormats?.[0]) setSelectedOption(mediaInfo.videoFormats[0]);
                    }}
                  >
                    <Film size={13} style={{ verticalAlign: '-2px', marginRight: 5 }} />
                    Video
                  </button>
                  <button
                    type="button"
                    className={`tab-btn ${optionTab === 'audio' ? 'active' : ''}`}
                    onClick={() => {
                      setOptionTab('audio');
                      if (mediaInfo?.audioFormats?.[0]) setSelectedOption(mediaInfo.audioFormats[0]);
                    }}
                  >
                    <Music size={13} style={{ verticalAlign: '-2px', marginRight: 5 }} />
                    Audio
                  </button>
                  <button
                    type="button"
                    className={`tab-btn ${optionTab === 'more' ? 'active' : ''}`}
                    onClick={() => {
                      setOptionTab('more');
                      if (mediaInfo?.moreFormats?.[0]) setSelectedOption(mediaInfo.moreFormats[0]);
                    }}
                  >
                    <Layers size={13} style={{ verticalAlign: '-2px', marginRight: 5 }} />
                    More
                  </button>
                </div>

                <div className="format-list" style={{ maxHeight: 245, flex: 1 }}>
                  {currentList.length === 0 ? (
                    <div style={{ fontSize: 13, color: 'var(--text-muted)', padding: '24px 8px', textAlign: 'center' }}>
                      No formats in this category.
                    </div>
                  ) : (
                    currentList.map((opt) => {
                      const isSel = selectedOption?.id === opt.id;
                      return (
                        <div
                          key={opt.id}
                          className={`format-row ${isSel ? 'selected' : ''}`}
                          onClick={() => setSelectedOption(opt)}
                        >
                          <div className="format-left">
                            <span className="radio-dot" />
                            <span>{opt.label}</span>
                            <span style={{ color: 'var(--text-muted)', fontSize: 11 }}>{opt.ext}</span>
                          </div>
                          <span style={{ color: 'var(--text-muted)', fontSize: 12, fontWeight: 600 }}>
                            {opt.sizeBytes ? formatBytes(opt.sizeBytes) : '—'}
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>

                <button
                  type="button"
                  className="btn-primary btn-animated"
                  style={{ width: '100%', padding: '13px 20px', fontSize: 15, borderRadius: 14 }}
                  disabled={!selectedOption}
                  onClick={handleDownloadClick}
                >
                  <Download size={17} />
                  <span>
                    Download
                    {selectedOption?.sizeBytes ? ` (${selectedOption.label} • ${formatBytes(selectedOption.sizeBytes)})` : selectedOption ? ` (${selectedOption.label})` : ''}
                  </span>
                </button>
              </>
            )}
          </section>
        </div>

        {/* Bottom Active Download Bar */}
        {latestDownload && (
          <div className="bottom-progress-bar">
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: '50%',
                background: 'var(--accent)',
                color: '#FFFFFF',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                cursor: 'pointer',
              }}
              onClick={onNavigateDownloads}
              title="View all downloads"
            >
              <Download size={16} />
            </div>

            <div style={{ minWidth: 190, maxWidth: 280 }}>
              <div className="dl-title">{latestDownload.fileName}</div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                {formatBytes(latestDownload.downloadedBytes)}
                {latestDownload.totalBytes ? ` / ${formatBytes(latestDownload.totalBytes)}` : ''}
                {latestDownload.status === 'downloading'
                  ? ` • ${formatSpeed(latestDownload.speedBytesPerSec)}`
                  : ` • ${latestDownload.status}`}
              </div>
            </div>

            <div className="progress-track">
              {latestDownload.status === 'downloading' && pct === null ? (
                <div className="progress-fill indeterminate" />
              ) : (
                <div
                  className="progress-fill"
                  style={{ width: `${latestDownload.status === 'completed' ? 100 : pct || 0}%` }}
                />
              )}
            </div>

            <div style={{ fontSize: 13, fontWeight: 700, minWidth: 42, textAlign: 'right' }}>
              {latestDownload.status === 'completed' ? '100%' : pct !== null ? `${pct}%` : '...'}
            </div>

            <div className="dl-actions">
              {latestDownload.status === 'downloading' ? (
                <button
                  type="button"
                  className="icon-btn"
                  title="Pause"
                  onClick={() => window.crabbiq.pauseDownload(latestDownload.id)}
                >
                  <Pause size={15} />
                </button>
              ) : latestDownload.status === 'paused' ? (
                <button
                  type="button"
                  className="icon-btn"
                  title="Resume"
                  onClick={() => window.crabbiq.resumeDownload(latestDownload.id)}
                >
                  <Play size={15} />
                </button>
              ) : null}
              <button
                type="button"
                className="icon-btn"
                title="Open Folder"
                onClick={() => window.crabbiq.openFolder(latestDownload.filePath)}
              >
                <FolderOpen size={15} />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
