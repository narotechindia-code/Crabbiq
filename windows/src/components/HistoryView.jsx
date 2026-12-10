import React, { useState } from 'react';
import { Trash2, FileCheck2, FolderOpen, RotateCcw } from 'lucide-react';
import { formatBytes } from '../utils/format';

export default function HistoryView({ downloads, onRefresh }) {
  const [confirmItem, setConfirmItem] = useState(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const historyItems = downloads.filter((d) =>
    ['completed', 'failed', 'cancelled'].includes(d.status)
  );

  const handleClear = async () => {
    await window.crabbiq.clearHistory();
    setConfirmClearAll(false);
    onRefresh();
  };

  const handleConfirmDelete = async () => {
    if (!confirmItem) return;
    await window.crabbiq.removeDownload(confirmItem.id);
    setConfirmItem(null);
    onRefresh();
  };

  return (
    <div className="page-pad" style={{ gap: 16 }}>
      <div className="section-header">
        <h2 style={{ margin: 0, fontSize: 24, fontWeight: 800 }}>History</h2>
        {historyItems.length > 0 && (
          <button type="button" className="btn-secondary btn-animated" onClick={() => setConfirmClearAll(true)}>
            <Trash2 size={14} />
            <span>Clear History</span>
          </button>
        )}
      </div>

      {historyItems.length === 0 ? (
        <div
          style={{
            padding: 48,
            textAlign: 'center',
            color: 'var(--text-muted)',
            background: 'var(--surface)',
            borderRadius: 16,
          }}
        >
          Your completed and past downloads will appear here.
        </div>
      ) : (
        <div className="download-list">
          {historyItems.map((item) => (
            <div key={item.id} className="download-card">
              {item.thumbnail ? (
                <img src={item.thumbnail} alt="" className="dl-thumb" />
              ) : (
                <div className="dl-thumb" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 11, color: 'var(--accent)' }}>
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
                  <span>{formatBytes(item.totalBytes || item.downloadedBytes)}</span>
                  <span>•</span>
                  <span>{new Date(item.completedAt || item.updatedAt).toLocaleString()}</span>
                  <span>•</span>
                  <span style={{ textTransform: 'capitalize', fontWeight: 600 }}>{item.status}</span>
                </div>
              </div>

              <div className="dl-actions">
                {item.status === 'completed' ? (
                  <button type="button" className="icon-btn" title="Open File" onClick={() => window.crabbiq.openFile(item.filePath)}>
                    <FileCheck2 size={15} />
                  </button>
                ) : (
                  <button type="button" className="icon-btn" title="Retry" onClick={() => window.crabbiq.retryDownload(item.id)}>
                    <RotateCcw size={15} />
                  </button>
                )}
                <button type="button" className="icon-btn" title="Open Folder" onClick={() => window.crabbiq.openFolder(item.filePath)}>
                  <FolderOpen size={15} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  title="Remove from History"
                  onClick={() => setConfirmItem(item)}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {(confirmItem || confirmClearAll) && (
        <div className="modal-backdrop" onClick={() => { setConfirmItem(null); setConfirmClearAll(false); }}>
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>
              {confirmClearAll ? 'Clear All History?' : 'Remove from History?'}
            </h3>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
              {confirmClearAll
                ? 'This will remove all completed, failed, and cancelled items from your history list.'
                : `Are you sure you want to remove ${confirmItem.fileName} from history?`}
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => { setConfirmItem(null); setConfirmClearAll(false); }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn-primary btn-animated"
                onClick={confirmClearAll ? handleClear : handleConfirmDelete}
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
