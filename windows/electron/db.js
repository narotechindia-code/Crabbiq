const initSqlJs = require('sql.js');
const fs = require('node:fs');
const path = require('node:path');

class CrabbiqDatabase {
  constructor(SQL, dataDir, defaultDownloadDir) {
    this.SQL = SQL;
    this.dataDir = dataDir;
    fs.mkdirSync(dataDir, { recursive: true });
    fs.mkdirSync(defaultDownloadDir, { recursive: true });

    this.dbPath = path.join(dataDir, 'crabbiq.db');
    this.defaultDownloadDir = defaultDownloadDir;

    if (fs.existsSync(this.dbPath)) {
      const fileBuffer = fs.readFileSync(this.dbPath);
      this.db = new SQL.Database(fileBuffer);
    } else {
      this.db = new SQL.Database();
    }
    this.initSchema();
    this.persist();
  }

  static async create(dataDir, defaultDownloadDir) {
    const wasmPath = require.resolve('sql.js/dist/sql-wasm.wasm');
    const SQL = await initSqlJs({ locateFile: () => wasmPath });
    return new CrabbiqDatabase(SQL, dataDir, defaultDownloadDir);
  }

  persist() {
    const data = this.db.export();
    const tmpPath = `${this.dbPath}.tmp`;
    fs.writeFileSync(tmpPath, Buffer.from(data));
    fs.renameSync(tmpPath, this.dbPath);
  }

  initSchema() {
    this.db.run(`
      CREATE TABLE IF NOT EXISTS downloads (
        id TEXT PRIMARY KEY,
        url TEXT NOT NULL,
        title TEXT NOT NULL,
        source TEXT,
        thumbnail TEXT,
        format TEXT,
        quality TEXT,
        formatId TEXT,
        isAudioOnly INTEGER DEFAULT 0,
        duration INTEGER,
        fileName TEXT NOT NULL,
        saveDir TEXT NOT NULL,
        filePath TEXT NOT NULL,
        totalBytes INTEGER,
        downloadedBytes INTEGER DEFAULT 0,
        speedBytesPerSec REAL DEFAULT 0,
        etaSeconds INTEGER,
        status TEXT NOT NULL DEFAULT 'queued',
        error TEXT,
        retries INTEGER DEFAULT 0,
        createdAt INTEGER NOT NULL,
        updatedAt INTEGER NOT NULL,
        completedAt INTEGER
      );

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);

    const defaults = this.getDefaultSettings();
    const stmt = this.db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
    for (const [key, val] of Object.entries(defaults)) {
      stmt.run([key, JSON.stringify(val)]);
    }
    stmt.free();
  }

  getDefaultSettings() {
    return {
      theme: 'light',
      accentColor: '#ED1218',
      downloadDir: this.defaultDownloadDir,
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
    };
  }

  getAllSettings() {
    const defaults = this.getDefaultSettings();
    if (!this.db) return defaults;
    const res = this.db.exec('SELECT key, value FROM settings');
    const result = { ...defaults };
    if (res.length > 0) {
      for (const row of res[0].values) {
        try {
          result[row[0]] = JSON.parse(row[1]);
        } catch {
          result[row[0]] = row[1];
        }
      }
    }
    return result;
  }

  updateSettings(patch) {
    const stmt = this.db.prepare(
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
    );
    for (const [key, val] of Object.entries(patch)) {
      stmt.run([key, JSON.stringify(val)]);
    }
    stmt.free();
    this.persist();
    return this.getAllSettings();
  }

  upsertDownload(item) {
    const stmt = this.db.prepare(`
      INSERT INTO downloads (
        id, url, title, source, thumbnail, format, quality, formatId, isAudioOnly,
        duration, fileName, saveDir, filePath, totalBytes, downloadedBytes,
        speedBytesPerSec, etaSeconds, status, error, retries, createdAt, updatedAt, completedAt
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        fileName = excluded.fileName,
        saveDir = excluded.saveDir,
        filePath = excluded.filePath,
        totalBytes = excluded.totalBytes,
        downloadedBytes = excluded.downloadedBytes,
        speedBytesPerSec = excluded.speedBytesPerSec,
        etaSeconds = excluded.etaSeconds,
        status = excluded.status,
        error = excluded.error,
        retries = excluded.retries,
        updatedAt = excluded.updatedAt,
        completedAt = excluded.completedAt
    `);
    stmt.run([
      item.id,
      item.url,
      item.title,
      item.source || null,
      item.thumbnail || null,
      item.format || null,
      item.quality || null,
      item.formatId || null,
      item.isAudioOnly ? 1 : 0,
      item.duration ?? null,
      item.fileName,
      item.saveDir,
      item.filePath,
      item.totalBytes ?? null,
      item.downloadedBytes || 0,
      item.speedBytesPerSec || 0,
      item.etaSeconds ?? null,
      item.status,
      item.error || null,
      item.retries || 0,
      item.createdAt,
      item.updatedAt,
      item.completedAt ?? null,
    ]);
    stmt.free();
    this.persist();
  }

  _rowsToDownloads(execRes) {
    if (!execRes || execRes.length === 0) return [];
    const { columns, values } = execRes[0];
    return values.map((row) => {
      const obj = {};
      columns.forEach((col, idx) => {
        obj[col] = row[idx];
      });
      obj.isAudioOnly = Boolean(obj.isAudioOnly);
      return obj;
    });
  }

  getAllDownloads() {
    if (!this.db) return [];
    const res = this.db.exec('SELECT * FROM downloads ORDER BY createdAt DESC');
    return this._rowsToDownloads(res);
  }

  getDownloadById(id) {
    const stmt = this.db.prepare('SELECT * FROM downloads WHERE id = ?');
    stmt.bind([id]);
    let obj = null;
    if (stmt.step()) {
      obj = stmt.getAsObject();
      obj.isAudioOnly = Boolean(obj.isAudioOnly);
    }
    stmt.free();
    return obj;
  }

  deleteDownload(id) {
    const stmt = this.db.prepare('DELETE FROM downloads WHERE id = ?');
    stmt.run([id]);
    stmt.free();
    this.persist();
  }

  clearHistory() {
    this.db.run("DELETE FROM downloads WHERE status IN ('completed', 'failed', 'cancelled')");
    this.persist();
  }

  close() {
    if (this.db) {
      this.persist();
      this.db.close();
      this.db = null;
    }
  }
}

module.exports = { CrabbiqDatabase };
