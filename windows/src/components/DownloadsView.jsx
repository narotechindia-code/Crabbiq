import React, { useState } from 'react';
import {
  Pause,
  Play,
  X,
  RotateCcw,
  FolderOpen,
  FileCheck2,
  Trash2,
  LayoutGrid,
  List,
  ArrowUpDown,
} from 'lucide-react';
import { formatBytes, formatSpeed, formatEta } from '../utils/format';

const FILTERS = ['all', 'active', 'queued', 'completed', 'failed'];

export default function DownloadsView({ downloads, onRefresh }) {
  const [filter, setFilter] = useState('all');
  const [viewMode, setViewMode] = useState('list');
  const [sortBy, setSortBy] = useState('newest');
  const [confirmDeleteItem, setConfirmDeleteItem] = useState(null);

  const filtered = downloads
    .filter((d) => {
      if (filter === 'all') return true;
      if (filter === 'active') return d.status === 'downloading' || d.status === 'paused';
      return d.status === filter;
    })
    .sort((a, b) => {
      if (sortBy === 'oldest') return a.createdAt - b.createdAt;
      if (sortBy === 'name') return (a.fileName || '').localeCompare(b.fileName || '');
      if (sortBy === 'size') return (b.totalBytes || b.downloadedBytes || 0) - (a.totalBytes || a.downloadedBytes || 0);
      return b.createdAt - a.createdAt;
    });

  const confirmRemove = async () => {
    if (!confirmDeleteItem) return;
    await window.crabbiq.removeDownload(confirmDeleteItem.id);
    setConfirmDeleteItem(null);
    onRefresh();
  };

  return (
    <div className="page-pad" style={{ gap: 16 }}>
      <div className="section-header" style={{ flexWrap: 'wrap', gap: 12 }}>
        <h2 style={{ margin: 0, fontSize: 24, fontWeight: 800 }}>Downloads</h2>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div className="filter-pills">
            {FILTERS.map((f) => (
              <button
                key={f}
                type="button"
                className={`filter-pill ${filter === f ? 'active' : ''}`}
                onClick={() => setFilter(f)}
              >
                {f.charAt(0).toUpperCase() + f.slice(1)}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <ArrowUpDown size={14} style={{ color: 'var(--text-muted)' }} />
            <select
              className="select-input"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              aria-label="Sort downloads"
            >
              <option value="newest">Newest</option>
              <option value="oldest">Oldest</option>
              <option value="name">Name (A–Z)</option>
              <option value="size">Size</option>
            </select>
          </div>

          <div style={{ display: 'flex', gap: 4 }}>
            <button
              type="button"
              className="icon-btn"
              style={viewMode === 'list' ? { background: 'var(--accent-soft)', color: 'var(--accent)' } : undefined}
              title="List view"
              onClick={() => setViewMode('list')}
            >
              <List size={16} />
            </button>
            <button
              type="button"
              className="icon-btn"
              style={viewMode === 'grid' ? { background: 'var(--accent-soft)', color: 'var(--accent)' } : undefined}
              title="Grid view"
              onClick={() => setViewMode('grid')}
            >
              <LayoutGrid size={16} />
            </button>
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div
          style={{
            padding: 48,
            textAlign: 'center',
            color: 'var(--text-muted)',
            background: 'var(--surface)',
            borderRadius: 16,
          }}
        >
          No downloads in this category yet.
        </div>
      ) : (
        <div className={viewMode === 'grid' ? 'downloads-grid' : 'download-list'}>
          {filtered.map((item) => {
            const pct =
              item.totalBytes > 0
                ? Math.min(100, Math.round((item.downloadedBytes / item.totalBytes) * 100))
                : null;

            return (
              <div key={item.id} className={viewMode === 'grid' ? 'download-grid-card' : 'download-card'}>
                {item.thumbnail ? (
                  <img
                    src={item.thumbnail}
                    alt=""
                    className="dl-thumb"
                    style={viewMode === 'grid' ? { width: '100%', height: 130 } : undefined}
                  />
                ) : (
                  <div
                    className="dl-thumb"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 800,
                      fontSize: 12,
                      color: 'var(--accent)',
                      ...(viewMode === 'grid' ? { width: '100%', height: 130 } : {}),
                    }}
                  >
                    {item.format || 'FILE'}
                  </div>
                )}

                <div className="dl-info">
                  <div className="dl-title">{item.fileName}</div>
                  <div className="dl-sub">
                    <span>{item.source || 'Web'}</span>
                    <span>•</span>
                    <span>{item.format}{item.quality ? ` (${item.quality})` : ''}</span>
                    <span>•</span>
                    <span>
                      {formatBytes(item.downloadedBytes)}
                      {item.totalBytes ? ` / ${formatBytes(item.totalBytes)}` : ''}
                    </span>
                    {item.status === 'downloading' && (
                      <>
                        <span>•</span>
                        <span style={{ color: 'var(--accent)', fontWeight: 700 }}>
                          {formatSpeed(item.speedBytesPerSec)}
                        </span>
                        {item.etaSeconds !== null && <span>• {formatEta(item.etaSeconds)}</span>}
                      </>
                    )}
                    <span>•</span>
                    <span style={{ textTransform: 'capitalize', fontWeight: 600 }}>{item.status}</span>
                  </div>

                  {(item.status === 'downloading' || item.status === 'paused' || item.status === 'queued') && (
                    <div className="progress-track" style={{ height: 5 }}>
                      {item.status === 'downloading' && pct === null ? (
                        <div className="progress-fill indeterminate" />
                      ) : (
                        <div className="progress-fill" style={{ width: `${pct || 0}%` }} />
                      )}
                    </div>
                  )}

                  {item.error && (
                    <div style={{ fontSize: 12, color: 'var(--accent)' }}>{item.error}</div>
                  )}
                </div>

                <div className="dl-actions">
                  {item.status === 'downloading' && (
                    <button type="button" className="icon-btn" title="Pause" onClick={() => window.crabbiq.pauseDownload(item.id)}>
                      <Pause size={15} />
                    </button>
                  )}
                  {item.status === 'paused' && (
                    <button type="button" className="icon-btn" title="Resume" onClick={() => window.crabbiq.resumeDownload(item.id)}>
                      <Play size={15} />
                    </button>
                  )}
                  {(item.status === 'failed' || item.status === 'cancelled') && (
                    <button type="button" className="icon-btn" title="Retry" onClick={() => window.crabbiq.retryDownload(item.id)}>
                      <RotateCcw size={15} />
                    </button>
                  )}
                  {(item.status === 'downloading' || item.status === 'queued' || item.status === 'paused') && (
                    <button type="button" className="icon-btn" title="Cancel" onClick={() => window.crabbiq.cancelDownload(item.id)}>
                      <X size={15} />
                    </button>
                  )}
                  {item.status === 'completed' && (
                    <button type="button" className="icon-btn" title="Open File" onClick={() => window.crabbiq.openFile(item.filePath)}>
                      <FileCheck2 size={15} />
                    </button>
                  )}
                  <button type="button" className="icon-btn" title="Open Folder" onClick={() => window.crabbiq.openFolder(item.filePath)}>
                    <FolderOpen size={15} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    title="Delete"
                    onClick={() => setConfirmDeleteItem(item)}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {confirmDeleteItem && (
        <div className="modal-backdrop" onClick={() => setConfirmDeleteItem(null)}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>Remove Download?</h3>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
              Are you sure you want to remove <strong>{confirmDeleteItem.fileName}</strong> from downloads?
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn-secondary" onClick={() => setConfirmDeleteItem(null)}>
                Cancel
              </button>
              <button type="button" className="btn-primary btn-animated" onClick={confirmRemove}>
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
