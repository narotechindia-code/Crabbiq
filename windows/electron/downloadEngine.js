const { EventEmitter } = require('node:events');
const { spawn } = require('node:child_process');
const http = require('node:http');
const https = require('node:https');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { validateRemoteUrl, sanitizeFilename, resolveSafeOutputPath } = require('./security');
const { resolveBinaryPath } = require('./extractor');

class TokenBucket {
  constructor(bytesPerSec = 0) {
    this.rate = bytesPerSec;
    this.tokens = bytesPerSec;
    this.lastRefill = Date.now();
  }

  setRate(bytesPerSec) {
    this.rate = Math.max(0, bytesPerSec || 0);
    this.tokens = this.rate;
    this.lastRefill = Date.now();
  }

  async consume(bytes) {
    if (!this.rate || this.rate <= 0) return;
    while (true) {
      const now = Date.now();
      const elapsedSec = (now - this.lastRefill) / 1000;
      if (elapsedSec > 0) {
        this.tokens = Math.min(this.rate, this.tokens + elapsedSec * this.rate);
        this.lastRefill = now;
      }
      if (this.tokens >= bytes) {
        this.tokens -= bytes;
        return;
      }
      const deficit = bytes - this.tokens;
      const waitMs = Math.max(10, Math.ceil((deficit / this.rate) * 1000));
      await new Promise((r) => setTimeout(r, waitMs));
    }
  }
}

function getCategorySubfolder(ext) {
  const e = (ext || '').toLowerCase();
  if (['mp4', 'mkv', 'webm', 'mov', 'avi', 'flv'].includes(e)) return 'Video';
  if (['mp3', 'm4a', 'opus', 'wav', 'flac', 'aac', 'ogg'].includes(e)) return 'Audio';
  if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg'].includes(e)) return 'Images';
  if (['pdf', 'doc', 'docx', 'txt', 'csv', 'xlsx', 'pptx'].includes(e)) return 'Documents';
  if (['zip', 'rar', '7z', 'tar', 'gz'].includes(e)) return 'Archives';
  return 'Other';
}

function resolveUniqueFilePath(baseDir, fileName, existingHandling) {
  let target = resolveSafeOutputPath(baseDir, fileName);
  if (existingHandling === 'overwrite') return { target, skip: false };
  if (fs.existsSync(target)) {
    if (existingHandling === 'skip') return { target, skip: true };
    const ext = path.extname(fileName);
    const stem = path.basename(fileName, ext);
    let idx = 1;
    while (fs.existsSync(target)) {
      target = resolveSafeOutputPath(baseDir, `${stem} (${idx})${ext}`);
      idx++;
    }
  }
  return { target, skip: false };
}

class DownloadEngine extends EventEmitter {
  constructor(db) {
    super();
    this.db = db;
    this.activeControllers = new Map(); // id -> { abort: fn }
    this.globalLimiter = new TokenBucket(0);
    this.applySettings();
    this.recoverInterruptedDownloads();
  }

  applySettings() {
    const s = this.db.getAllSettings();
    const globalBytes = (s.speedLimitKbps || 0) * 1024;
    this.globalLimiter.setRate(globalBytes);
  }

  recoverInterruptedDownloads() {
    const all = this.db.getAllDownloads();
    for (const item of all) {
      if (item.status === 'downloading') {
        item.status = 'paused';
        item.speedBytesPerSec = 0;
        item.etaSeconds = null;
        item.updatedAt = Date.now();
        this.db.upsertDownload(item);
      }
    }
  }

  enqueue(request) {
    const settings = this.db.getAllSettings();
    const ext = (request.rawExt || request.format || 'mp4').toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin';
    let saveDir = request.saveDir || settings.downloadDir || this.db.defaultDownloadDir;
    if (settings.organizeByFileType) {
      saveDir = path.join(saveDir, getCategorySubfolder(ext));
    }
    fs.mkdirSync(saveDir, { recursive: true });

    const baseTitle = sanitizeFilename(request.title || 'download');
    const fileName = baseTitle.toLowerCase().endsWith(`.${ext}`) ? baseTitle : `${baseTitle}.${ext}`;
    const { target, skip } = resolveUniqueFilePath(saveDir, fileName, settings.existingFileHandling);

    const now = Date.now();
    const item = {
      id: crypto.randomUUID(),
      url: request.url.trim(),
      title: request.title || fileName,
      source: request.source || null,
      thumbnail: request.thumbnail || null,
      format: ext.toUpperCase(),
      quality: request.quality || null,
      formatId: request.formatId || 'best',
      convertToAudio: request.convertToAudio || null,
      isDirect: Boolean(request.isDirect),
      isAudioOnly: Boolean(request.isAudioOnly),
      duration: request.duration ?? null,
      fileName: path.basename(target),
      saveDir,
      filePath: target,
      totalBytes: request.sizeBytes ?? null,
      downloadedBytes: 0,
      speedBytesPerSec: 0,
      etaSeconds: null,
      status: skip ? 'completed' : 'queued',
      error: null,
      retries: 0,
      createdAt: now,
      updatedAt: now,
      completedAt: skip ? now : null,
    };

    this.db.upsertDownload(item);
    this.emitUpdate(item);
    if (!skip) {
      this.processQueue();
    }
    return item;
  }

  emitUpdate(item) {
    this.emit('updated', item);
  }

  processQueue() {
    const settings = this.db.getAllSettings();
    const maxConc = Math.max(1, Number(settings.maxSimultaneousDownloads) || 3);
    if (this.activeControllers.size >= maxConc) return;

    const all = this.db.getAllDownloads();
    const queued = all.filter((d) => d.status === 'queued').reverse(); // FIFO
    for (const item of queued) {
      if (this.activeControllers.size >= maxConc) break;
      this.startItem(item);
    }
  }

  startItem(item) {
    if (this.activeControllers.has(item.id)) return;
    item.status = 'downloading';
    item.error = null;
    item.updatedAt = Date.now();
    this.db.upsertDownload(item);
    this.emitUpdate(item);

    if (item.isDirect || item.formatId === 'direct') {
      this.runDirectDownload(item);
    } else {
      this.runYtDlpDownload(item);
    }
  }

  async runDirectDownload(item) {
    let aborted = false;
    let activeReq = null;
    let activeStream = null;
    const partPath = `${item.filePath}.part`;

    this.activeControllers.set(item.id, {
      abort: (reason) => {
        aborted = true;
        if (activeReq) activeReq.destroy();
        if (activeStream) activeStream.destroy();
        item._abortReason = reason;
      },
    });

    try {
      let currentUrl = item.url;
      let existingBytes = fs.existsSync(partPath) ? fs.statSync(partPath).size : 0;

      // Follow redirects safely
      let res = null;
      for (let r = 0; r <= 5; r++) {
        const parsed = await validateRemoteUrl(currentUrl);
        const client = parsed.protocol === 'https:' ? https : http;
        const headers = { 'User-Agent': 'CRABBIQ/1.0' };
        if (existingBytes > 0) {
          headers.Range = `bytes=${existingBytes}-`;
        }

        res = await new Promise((resolve, reject) => {
          const req = client.get(currentUrl, { headers, timeout: 30000 }, resolve);
          activeReq = req;
          req.on('timeout', () => req.destroy(new Error('Connection timed out')));
          req.on('error', reject);
        });

        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          currentUrl = new URL(res.headers.location, currentUrl).toString();
          continue;
        }
        break;
      }

      if (!res || (res.statusCode !== 200 && res.statusCode !== 206)) {
        throw new Error(`HTTP error ${res ? res.statusCode : 'unknown'}`);
      }

      const isPartial = res.statusCode === 206;
      if (!isPartial && existingBytes > 0) {
        existingBytes = 0; // Server ignored Range, restart from 0
      }

      const contentLen = res.headers['content-length'] ? Number(res.headers['content-length']) : null;
      if (contentLen && Number.isFinite(contentLen)) {
        item.totalBytes = existingBytes + contentLen;
      }
      item.downloadedBytes = existingBytes;

      const writeStream = fs.createWriteStream(partPath, { flags: isPartial ? 'a' : 'w' });
      activeStream = writeStream;

      const settings = this.db.getAllSettings();
      const perDlLimiter = new TokenBucket((settings.perDownloadSpeedLimitKbps || 0) * 1024);

      let lastTickTime = Date.now();
      let lastTickBytes = item.downloadedBytes;

      for await (const chunk of res) {
        if (aborted) break;
        await this.globalLimiter.consume(chunk.length);
        await perDlLimiter.consume(chunk.length);
        if (aborted) break;

        if (!writeStream.write(chunk)) {
          await new Promise((resolve) => writeStream.once('drain', resolve));
        }

        item.downloadedBytes += chunk.length;
        const now = Date.now();
        const dt = (now - lastTickTime) / 1000;
        if (dt >= 0.4) {
          const speed = (item.downloadedBytes - lastTickBytes) / dt;
          item.speedBytesPerSec = speed;
          if (item.totalBytes && speed > 0) {
            item.etaSeconds = Math.max(0, Math.round((item.totalBytes - item.downloadedBytes) / speed));
          } else {
            item.etaSeconds = null;
          }
          item.updatedAt = now;
          lastTickTime = now;
          lastTickBytes = item.downloadedBytes;
          this.db.upsertDownload(item);
          this.emitUpdate({ ...item });
        }
      }

      await new Promise((resolve) => writeStream.end(resolve));

      if (aborted) {
        this.handleAbortCleanup(item, partPath);
        return;
      }

      // Atomic rename .part -> final path
      fs.renameSync(partPath, item.filePath);
      const finalSize = fs.statSync(item.filePath).size;
      item.downloadedBytes = finalSize;
      item.totalBytes = item.totalBytes || finalSize;
      item.speedBytesPerSec = 0;
      item.etaSeconds = 0;
      item.status = 'completed';
      item.completedAt = Date.now();
      item.updatedAt = Date.now();
      this.db.upsertDownload(item);
      this.emitUpdate(item);
    } catch (err) {
      if (aborted) {
        this.handleAbortCleanup(item, partPath);
      } else {
        this.handleFailure(item, err.message);
      }
    } finally {
      this.activeControllers.delete(item.id);
      this.processQueue();
    }
  }

  runYtDlpDownload(item) {
    const ytdlpPath = resolveBinaryPath('yt-dlp.exe');
    const ffmpegPath = resolveBinaryPath('ffmpeg.exe');
    if (!ytdlpPath) {
      this.handleFailure(item, 'yt-dlp.exe not found');
      this.processQueue();
      return;
    }

    const settings = this.db.getAllSettings();
    const stem = path.basename(item.filePath, path.extname(item.filePath));
    const outputTemplate = path.join(path.dirname(item.filePath), `${stem}.%(ext)s`);

    const args = [
      '--newline',
      '--progress',
      '--no-playlist',
      '--continue',
      '-o', item.isAudioOnly ? outputTemplate : item.filePath,
    ];

    if (ffmpegPath) {
      args.push('--ffmpeg-location', path.dirname(ffmpegPath));
    }

    const limitKbps = settings.perDownloadSpeedLimitKbps || settings.speedLimitKbps || 0;
    if (limitKbps > 0) {
      args.push('--limit-rate', `${limitKbps}K`);
    }

    if (item.convertToAudio) {
      args.push('-f', 'bestaudio/best', '-x', '--audio-format', item.convertToAudio);
    } else if (item.isAudioOnly) {
      args.push('-f', item.formatId && item.formatId !== 'best' ? item.formatId : 'bestaudio/best');
    } else if (item.formatId && item.formatId !== 'best') {
      args.push('-f', item.formatId, '--merge-output-format', (item.format || 'mp4').toLowerCase());
    } else {
      args.push('-f', 'bestvideo+bestaudio/best', '--merge-output-format', 'mp4');
    }

    args.push(item.url);

    let aborted = false;
    const child = spawn(ytdlpPath, args, { windowsHide: true });

    this.activeControllers.set(item.id, {
      abort: (reason) => {
        aborted = true;
        item._abortReason = reason;
        child.kill('SIGTERM');
      },
    });

    let lastErr = '';
    child.stdout.on('data', (buf) => {
      const lines = buf.toString().split(/\r?\n/);
      for (const line of lines) {
        // Parse: [download]  45.2% of ~ 123.45MiB at  4.56MiB/s ETA 00:15
        const m = line.match(/\[download\]\s+(\d+(?:\.\d+)?)%\s+of\s+~?\s*([\d.]+)([KMG]i?B)\s+at\s+([\d.]+)([KMG]i?B)\/s(?:\s+ETA\s+(\d+:\d+))?/i);
        if (m) {
          const pct = parseFloat(m[1]) / 100;
          const totalBytes = parseSizeToBytes(parseFloat(m[2]), m[3]);
          const speed = parseSizeToBytes(parseFloat(m[4]), m[5]);
          item.totalBytes = totalBytes;
          item.downloadedBytes = Math.round(totalBytes * pct);
          item.speedBytesPerSec = speed;
          item.etaSeconds = m[6] ? parseEta(m[6]) : null;
          item.updatedAt = Date.now();
          this.db.upsertDownload(item);
          this.emitUpdate({ ...item });
        }
      }
    });

    child.stderr.on('data', (buf) => {
      lastErr = buf.toString().trim() || lastErr;
    });

    child.on('close', (code) => {
      this.activeControllers.delete(item.id);
      if (aborted) {
        this.handleAbortCleanup(item, `${item.filePath}.part`);
      } else if (code === 0) {
        if (!fs.existsSync(item.filePath)) {
          // If yt-dlp wrote a different audio extension (e.g. .opus or .webm), locate it
          const dir = path.dirname(item.filePath);
          const stem = path.basename(item.filePath, path.extname(item.filePath));
          const match = fs.readdirSync(dir).find((f) => f.startsWith(stem + '.') && !f.endsWith('.part'));
          if (match) {
            item.fileName = match;
            item.filePath = path.join(dir, match);
            item.format = path.extname(match).replace('.', '').toUpperCase();
          }
        }
        const finalSize = fs.existsSync(item.filePath) ? fs.statSync(item.filePath).size : item.totalBytes || 0;
        item.downloadedBytes = finalSize;
        item.totalBytes = finalSize || item.totalBytes;
        item.speedBytesPerSec = 0;
        item.etaSeconds = 0;
        item.status = 'completed';
        item.completedAt = Date.now();
        item.updatedAt = Date.now();
        this.db.upsertDownload(item);
        this.emitUpdate(item);
      } else {
        this.handleFailure(item, lastErr || `yt-dlp exited with code ${code}`);
      }
      this.processQueue();
    });
  }

  handleAbortCleanup(item, partPath) {
    const reason = item._abortReason || 'paused';
    delete item._abortReason;
    item.speedBytesPerSec = 0;
    item.etaSeconds = null;
    item.status = reason === 'cancelled' ? 'cancelled' : 'paused';
    item.updatedAt = Date.now();
    if (reason === 'cancelled' && fs.existsSync(partPath)) {
      try { fs.unlinkSync(partPath); } catch {}
    }
    this.db.upsertDownload(item);
    this.emitUpdate(item);
  }

  handleFailure(item, errorMsg) {
    const settings = this.db.getAllSettings();
    item.speedBytesPerSec = 0;
    item.etaSeconds = null;
    if (settings.autoRetry && (item.retries || 0) < 2) {
      item.retries = (item.retries || 0) + 1;
      item.status = 'queued';
      item.error = `Retrying (${item.retries}/2): ${errorMsg}`;
      item.updatedAt = Date.now();
      this.db.upsertDownload(item);
      this.emitUpdate(item);
      setTimeout(() => this.processQueue(), 2000);
      return;
    }
    item.status = 'failed';
    item.error = errorMsg;
    item.updatedAt = Date.now();
    this.db.upsertDownload(item);
    this.emitUpdate(item);
  }

  pause(id) {
    const ctrl = this.activeControllers.get(id);
    if (ctrl) {
      ctrl.abort('paused');
      return;
    }
    const item = this.db.getDownloadById(id);
    if (item && item.status === 'queued') {
      item.status = 'paused';
      item.updatedAt = Date.now();
      this.db.upsertDownload(item);
      this.emitUpdate(item);
    }
  }

  resume(id) {
    const item = this.db.getDownloadById(id);
    if (!item) return;
    if (item.status === 'paused' || item.status === 'failed') {
      item.status = 'queued';
      item.error = null;
      item.updatedAt = Date.now();
      this.db.upsertDownload(item);
      this.emitUpdate(item);
      this.processQueue();
    }
  }

  cancel(id) {
    const ctrl = this.activeControllers.get(id);
    if (ctrl) {
      ctrl.abort('cancelled');
      return;
    }
    const item = this.db.getDownloadById(id);
    if (item) {
      item.status = 'cancelled';
      item.speedBytesPerSec = 0;
      item.updatedAt = Date.now();
      this.db.upsertDownload(item);
      this.emitUpdate(item);
    }
  }

  retry(id) {
    const item = this.db.getDownloadById(id);
    if (!item) return;
    item.retries = 0;
    item.status = 'queued';
    item.error = null;
    item.updatedAt = Date.now();
    this.db.upsertDownload(item);
    this.emitUpdate(item);
    this.processQueue();
  }

  pauseAll() {
    for (const item of this.db.getAllDownloads()) {
      if (item.status === 'downloading' || item.status === 'queued') {
        this.pause(item.id);
      }
    }
  }

  resumeAll() {
    for (const item of this.db.getAllDownloads()) {
      if (item.status === 'paused') {
        this.resume(item.id);
      }
    }
  }
}

function parseSizeToBytes(val, unit) {
  const u = unit.toLowerCase();
  const mult = u.startsWith('k') ? 1024 : u.startsWith('m') ? 1024 ** 2 : u.startsWith('g') ? 1024 ** 3 : 1;
  return Math.round(val * mult);
}

function parseEta(str) {
  const parts = str.split(':').map(Number);
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

module.exports = { DownloadEngine, TokenBucket };
