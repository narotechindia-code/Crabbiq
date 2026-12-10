import React, { useState } from 'react';
import { FolderOpen, Palette, Download, Gauge, Monitor, Info } from 'lucide-react';

const SPEED_PRESETS = [
  { label: 'Unlimited', value: 0 },
  { label: '100 KB/s', value: 100 },
  { label: '250 KB/s', value: 250 },
  { label: '500 KB/s', value: 500 },
  { label: '1 MB/s', value: 1024 },
  { label: '2 MB/s', value: 2048 },
  { label: '5 MB/s', value: 5120 },
];

const ACCENT_PRESETS = ['#ED1218', '#D90429', '#2563EB', '#7C3AED', '#EA580C', '#111115'];

const SECTIONS = [
  { id: 'appearance', label: 'Appearance', icon: Palette },
  { id: 'downloads', label: 'Downloads', icon: Download },
  { id: 'speed', label: 'Speed Limit', icon: Gauge },
  { id: 'windows', label: 'Windows & Popup', icon: Monitor },
  { id: 'about', label: 'About', icon: Info },
];

function Toggle({ value, onChange }) {
  return (
    <button
      type="button"
      className={`toggle ${value ? 'on' : ''}`}
      onClick={() => onChange(!value)}
      aria-pressed={value}
    />
  );
}

export default function SettingsView({ settings, appInfo, onUpdate }) {
  const [section, setSection] = useState('appearance');
  const [customSpeed, setCustomSpeed] = useState(
    SPEED_PRESETS.some((p) => p.value === settings.speedLimitKbps) ? '' : String(settings.speedLimitKbps || '')
  );

  const isPresetSpeed = SPEED_PRESETS.some((p) => p.value === settings.speedLimitKbps);

  return (
    <div className="page-pad" style={{ gap: 18 }}>
      <h2 style={{ margin: 0, fontSize: 24, fontWeight: 800 }}>Settings</h2>

      <div className="settings-shell">
        <aside className="settings-sidebar">
          {SECTIONS.map((s) => {
            const Icon = s.icon;
            return (
              <button
                key={s.id}
                type="button"
                className={`settings-nav-btn ${section === s.id ? 'active' : ''}`}
                onClick={() => setSection(s.id)}
              >
                <Icon size={16} />
                <span>{s.label}</span>
              </button>
            );
          })}
        </aside>

        <div className="settings-panel">
          {section === 'appearance' && (
            <div className="settings-card">
              <h3>Appearance & Branding</h3>
              <div className="setting-row">
                <div className="setting-label">
                  <span>Theme</span>
                  <small>Light, Dark, or follow Windows</small>
                </div>
                <select
                  className="select-input"
                  value={settings.theme}
                  onChange={(e) => onUpdate({ theme: e.target.value })}
                >
                  <option value="light">Light</option>
                  <option value="dark">Dark</option>
                  <option value="system">System</option>
                </select>
              </div>

              <div className="setting-row">
                <div className="setting-label">
                  <span>Accent Color</span>
                  <small>Default: #ED1218</small>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {ACCENT_PRESETS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => onUpdate({ accentColor: c })}
                      style={{
                        width: 24,
                        height: 24,
                        borderRadius: '50%',
                        border: settings.accentColor === c ? '2px solid var(--text)' : '2px solid transparent',
                        background: c,
                        cursor: 'pointer',
                      }}
                      title={c}
                    />
                  ))}
                  <input
                    type="color"
                    value={settings.accentColor}
                    onChange={(e) => onUpdate({ accentColor: e.target.value })}
                    style={{ width: 28, height: 24, border: 'none', background: 'transparent', cursor: 'pointer' }}
                  />
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-label">
                  <span>Typography</span>
                  <small>Official font bundled locally</small>
                </div>
                <span style={{ fontWeight: 700, color: 'var(--accent)' }}>Gabarito</span>
              </div>
            </div>
          )}

          {section === 'downloads' && (
            <>
              <div className="settings-card">
                <h3>Storage & Formats</h3>
                <div className="setting-row">
                  <div className="setting-label" style={{ flex: 1, minWidth: 0 }}>
                    <span>Default Download Location</span>
                    <small style={{ wordBreak: 'break-all' }}>{settings.downloadDir}</small>
                  </div>
                  <button
                    type="button"
                    className="btn-secondary btn-animated"
                    onClick={() => window.crabbiq.chooseDownloadDir()}
                  >
                    <FolderOpen size={14} />
                    <span>Browse</span>
                  </button>
                </div>

                <div className="setting-row">
                  <div className="setting-label"><span>Default Video Format</span></div>
                  <select className="select-input" value={settings.defaultVideoFormat} onChange={(e) => onUpdate({ defaultVideoFormat: e.target.value })}>
                    <option value="mp4">MP4</option>
                    <option value="mkv">MKV</option>
                    <option value="webm">WEBM</option>
                  </select>
                </div>

                <div className="setting-row">
                  <div className="setting-label"><span>Default Audio Format</span></div>
                  <select className="select-input" value={settings.defaultAudioFormat} onChange={(e) => onUpdate({ defaultAudioFormat: e.target.value })}>
                    <option value="mp3">MP3</option>
                    <option value="m4a">M4A</option>
                    <option value="opus">OPUS</option>
                  </select>
                </div>

                <div className="setting-row">
                  <div className="setting-label"><span>Preferred Quality</span></div>
                  <select className="select-input" value={settings.preferredQuality} onChange={(e) => onUpdate({ preferredQuality: e.target.value })}>
                    <option value="best">Best Available</option>
                    <option value="2160p">4K (2160p)</option>
                    <option value="1080p">1080p (FHD)</option>
                    <option value="720p">720p (HD)</option>
                  </select>
                </div>
              </div>

              <div className="settings-card">
                <h3>Queue & File Rules</h3>
                <div className="setting-row">
                  <div className="setting-label"><span>Max Simultaneous Downloads</span></div>
                  <select className="select-input" value={settings.maxSimultaneousDownloads} onChange={(e) => onUpdate({ maxSimultaneousDownloads: Number(e.target.value) })}>
                    {[1, 2, 3, 4, 5].map((n) => (<option key={n} value={n}>{n}</option>))}
                  </select>
                </div>

                <div className="setting-row">
                  <div className="setting-label"><span>Existing File Handling</span></div>
                  <select className="select-input" value={settings.existingFileHandling} onChange={(e) => onUpdate({ existingFileHandling: e.target.value })}>
                    <option value="rename">Auto-rename (1), (2)</option>
                    <option value="overwrite">Overwrite</option>
                    <option value="skip">Skip</option>
                  </select>
                </div>

                <div className="setting-row">
                  <div className="setting-label"><span>Automatic Retry</span></div>
                  <Toggle value={settings.autoRetry} onChange={(v) => onUpdate({ autoRetry: v })} />
                </div>

                <div className="setting-row">
                  <div className="setting-label">
                    <span>Organize by File Type</span>
                    <small>Create Video, Audio, Images subfolders</small>
                  </div>
                  <Toggle value={settings.organizeByFileType} onChange={(v) => onUpdate({ organizeByFileType: v })} />
                </div>
              </div>
            </>
          )}

          {section === 'speed' && (
            <div className="settings-card">
              <h3>Bandwidth & Speed Limit</h3>
              <div className="setting-row">
                <div className="setting-label">
                  <span>Global Speed Limit</span>
                  <small>Throttles active downloads in real time</small>
                </div>
                <select
                  className="select-input"
                  value={isPresetSpeed ? settings.speedLimitKbps : 'custom'}
                  onChange={(e) => {
                    if (e.target.value === 'custom') return;
                    onUpdate({ speedLimitKbps: Number(e.target.value) });
                  }}
                >
                  {SPEED_PRESETS.map((p) => (
                    <option key={p.value} value={p.value}>{p.label}</option>
                  ))}
                  <option value="custom">Custom...</option>
                </select>
              </div>

              <div className="setting-row">
                <div className="setting-label">
                  <span>Custom Limit (KB/s)</span>
                  <small>0 = Unlimited</small>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    type="number"
                    min="0"
                    className="text-input"
                    style={{ width: 100 }}
                    placeholder="KB/s"
                    value={customSpeed}
                    onChange={(e) => setCustomSpeed(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn-secondary btn-animated"
                    onClick={() => onUpdate({ speedLimitKbps: Math.max(0, Number(customSpeed) || 0) })}
                  >
                    Apply
                  </button>
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-label">
                  <span>Per-Download Limit (KB/s)</span>
                  <small>0 = Unlimited</small>
                </div>
                <input
                  type="number"
                  min="0"
                  className="text-input"
                  style={{ width: 100 }}
                  value={settings.perDownloadSpeedLimitKbps || 0}
                  onChange={(e) => onUpdate({ perDownloadSpeedLimitKbps: Math.max(0, Number(e.target.value) || 0) })}
                />
              </div>
            </div>
          )}

          {section === 'windows' && (
            <div className="settings-card">
              <h3>Windows Clipboard, Tray & Popup</h3>
              <div className="setting-row">
                <div className="setting-label">
                  <span>Clipboard Detection</span>
                  <small>Notify & open popup when a supported URL is copied</small>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <button
                    type="button"
                    className="btn-secondary btn-animated"
                    onClick={() => window.crabbiq.testClipboardNotification()}
                  >
                    Test Popup
                  </button>
                  <Toggle value={settings.clipboardDetection} onChange={(v) => onUpdate({ clipboardDetection: v })} />
                </div>
              </div>

              <div className="setting-row">
                <div className="setting-label"><span>Notification Cooldown (seconds)</span></div>
                <input
                  type="number"
                  min="3"
                  max="3600"
                  className="text-input"
                  style={{ width: 90 }}
                  value={settings.notificationCooldownSec}
                  onChange={(e) => onUpdate({ notificationCooldownSec: Math.max(3, Number(e.target.value) || 15) })}
                />
              </div>

              <div className="setting-row">
                <div className="setting-label"><span>Minimize to System Tray</span></div>
                <Toggle value={settings.minimizeToTray} onChange={(v) => onUpdate({ minimizeToTray: v })} />
              </div>

              <div className="setting-row">
                <div className="setting-label">
                  <span>Start with Windows</span>
                  <small>{appInfo?.isPortable ? 'Disabled in Portable mode' : 'Launch automatically at sign-in'}</small>
                </div>
                <Toggle
                  value={settings.startWithWindows}
                  onChange={(v) => !appInfo?.isPortable && onUpdate({ startWithWindows: v })}
                />
              </div>

              <div className="setting-row">
                <div className="setting-label"><span>Popup Always-on-Top</span></div>
                <Toggle value={settings.popupAlwaysOnTop} onChange={(v) => onUpdate({ popupAlwaysOnTop: v })} />
              </div>

              <div className="setting-row">
                <div className="setting-label"><span>Show Download Popup on Copy</span></div>
                <Toggle value={settings.showDownloadPopup} onChange={(v) => onUpdate({ showDownloadPopup: v })} />
              </div>

              <div className="setting-row">
                <div className="setting-label"><span>Popup Position</span></div>
                <select className="select-input" value={settings.popupPosition} onChange={(e) => onUpdate({ popupPosition: e.target.value })}>
                  <option value="bottom-right">Bottom Right</option>
                  <option value="top-right">Top Right</option>
                  <option value="bottom-left">Bottom Left</option>
                  <option value="top-left">Top Left</option>
                </select>
              </div>
            </div>
          )}

          {section === 'about' && (
            <div className="settings-card">
              <h3>About CRABBIQ</h3>
              <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                <img src="./logo.png" alt="CRABBIQ" style={{ width: 52, height: 52, objectFit: 'contain' }} />
                <div>
                  <div style={{ fontWeight: 800, fontSize: 19 }}>
                    CRABBIQ v{appInfo?.version || '1.0.0'} {appInfo?.isPortable ? '(Portable)' : '(Installed)'}
                  </div>
                  <div style={{ fontSize: 14, color: 'var(--accent)', fontWeight: 700 }}>
                    Developed by Narotech India
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                    Data Directory: {appInfo?.dataDir || 'Local'}
                  </div>
                </div>
              </div>

              <div className="setting-row" style={{ paddingTop: 12, borderTop: '1px solid var(--border)' }}>
                <div className="setting-label">
                  <span>Official Website</span>
                  <small>https://crabbiq.narotechindia.workers.dev</small>
                </div>
                <button
                  type="button"
                  className="btn-secondary btn-animated"
                  onClick={() => window.crabbiq.openExternal('https://crabbiq.narotechindia.workers.dev')}
                >
                  Open Website
                </button>
              </div>

              <div className="setting-row">
                <div className="setting-label">
                  <span>Updates &amp; Releases</span>
                  <small>Check GitHub Releases for newer versions</small>
                </div>
                <button
                  type="button"
                  className="btn-primary btn-animated"
                  onClick={() => window.crabbiq.openExternal('https://github.com/narotechindia-code/Crabbiq/releases/latest')}
                >
                  Check for Updates
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
