const { execFile } = require('node:child_process');
const http = require('node:http');
const https = require('node:https');
const path = require('node:path');
const fs = require('node:fs');
const { validateRemoteUrl, sanitizeFilename } = require('./security');

function resolveBinaryPath(name) {
  const candidates = [];
  if (process.resourcesPath) {
    candidates.push(path.join(process.resourcesPath, 'bin', name));
  }
  candidates.push(path.join(__dirname, '..', 'resources', 'bin', name));
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

function getSourceName(url, extractorKey) {
  if (extractorKey && extractorKey !== 'generic') {
    return extractorKey;
  }
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    return host;
  } catch {
    return 'Web';
  }
}

function formatResolutionLabel(height) {
  if (!height) return null;
  if (height >= 2160) return `4K (${height}p)`;
  if (height >= 1440) return `2K (${height}p)`;
  if (height >= 1080) return `1080p (FHD)`;
  if (height >= 720) return `720p (HD)`;
  return `${height}p`;
}

async function probeDirectUrl(url, maxRedirects = 5) {
  let currentUrl = url;
  for (let i = 0; i <= maxRedirects; i++) {
    const parsed = await validateRemoteUrl(currentUrl);
    const client = parsed.protocol === 'https:' ? https : http;

    const result = await new Promise((resolve, reject) => {
      const req = client.request(
        currentUrl,
        {
          method: 'HEAD',
          timeout: 15000,
          headers: { 'User-Agent': 'CRABBIQ/1.0' },
        },
        (res) => {
          res.resume();
          resolve(res);
        }
      );
      req.on('timeout', () => {
        req.destroy(new Error('Request timed out'));
      });
      req.on('error', reject);
      req.end();
    });

    if (result.statusCode >= 300 && result.statusCode < 400 && result.headers.location) {
      currentUrl = new URL(result.headers.location, currentUrl).toString();
      continue;
    }

    if (result.statusCode >= 400) {
      throw new Error(`Server returned HTTP ${result.statusCode}`);
    }

    const contentType = (result.headers['content-type'] || '').split(';')[0].trim();
    const contentLength = result.headers['content-length'] ? Number(result.headers['content-length']) : null;
    const disposition = result.headers['content-disposition'] || '';

    let fileName = null;
    const fnMatch = disposition.match(/filename\*?=(?:UTF-8'')?["']?([^"';\n]+)["']?/i);
    if (fnMatch && fnMatch[1]) {
      fileName = decodeURIComponent(fnMatch[1].trim());
    }
    if (!fileName) {
      const urlPath = new URL(currentUrl).pathname;
      const base = path.basename(urlPath);
      if (base && base !== '/') fileName = decodeURIComponent(base);
    }
    if (!fileName) {
      const ext = contentType.includes('/') ? contentType.split('/')[1].split('+')[0] : 'bin';
      fileName = `download.${ext}`;
    }
    fileName = sanitizeFilename(fileName);
    const ext = path.extname(fileName).replace('.', '').toLowerCase() || 'bin';

    const isVideo = contentType.startsWith('video/');
    const isAudio = contentType.startsWith('audio/');
    const option = {
      id: 'direct',
      formatId: 'direct',
      label: isVideo ? 'Original Video' : isAudio ? 'Original Audio' : 'Direct File',
      ext: ext.toUpperCase(),
      rawExt: ext,
      sizeBytes: Number.isFinite(contentLength) && contentLength > 0 ? contentLength : null,
      isAudioOnly: isAudio,
      isDirect: true,
      resolution: null,
      codec: contentType || null,
    };

    return {
      url: currentUrl,
      isDirect: true,
      title: fileName,
      source: getSourceName(currentUrl),
      thumbnail: contentType.startsWith('image/') ? currentUrl : null,
      duration: null,
      videoFormats: isVideo ? [option] : [],
      audioFormats: isAudio ? [option] : [],
      moreFormats: !isVideo && !isAudio ? [option] : [option],
      directFileName: fileName,
    };
  }
  throw new Error('Too many redirects');
}

async function extractWithYtDlp(url) {
  const ytdlpPath = resolveBinaryPath('yt-dlp.exe');
  if (!ytdlpPath) {
    throw new Error('yt-dlp binary is not available.');
  }

  return new Promise((resolve, reject) => {
    execFile(
      ytdlpPath,
      ['--dump-single-json', '--no-warnings', '--no-playlist', url],
      { timeout: 30000, maxBuffer: 15 * 1024 * 1024, windowsHide: true },
      (err, stdout, stderr) => {
        if (err) {
          return reject(new Error(stderr?.trim() || err.message));
        }
        try {
          const data = JSON.parse(stdout);
          resolve(data);
        } catch (parseErr) {
          reject(new Error('Failed to parse extractor output: ' + parseErr.message));
        }
      }
    );
  });
}

function buildFormatOptions(info) {
  const formats = Array.isArray(info.formats) ? info.formats : [];
  const videoByHeight = new Map();
  const audioFormats = [];
  const moreFormats = [];

  for (const f of formats) {
    const hasVideo = f.vcodec && f.vcodec !== 'none';
    const hasAudio = f.acodec && f.acodec !== 'none';
    const sizeBytes = f.filesize || f.filesize_approx || null;

    if (hasVideo && f.height) {
      const existing = videoByHeight.get(f.height);
      const preferMp4 = f.ext === 'mp4';
      const score = (preferMp4 ? 1000 : 0) + (hasAudio ? 500 : 0) + (f.tbr || 0);
      if (!existing || score > existing._score) {
        videoByHeight.set(f.height, {
          id: `v-${f.height}`,
          formatId: hasAudio ? f.format_id : `${f.format_id}+bestaudio/best`,
          label: formatResolutionLabel(f.height),
          ext: 'MP4',
          rawExt: 'mp4',
          height: f.height,
          fps: f.fps || null,
          sizeBytes,
          isAudioOnly: false,
          isDirect: false,
          codec: f.vcodec,
          _score: score,
        });
      }
    } else if (!hasVideo && hasAudio) {
      audioFormats.push({
        id: `a-${f.format_id}`,
        formatId: f.format_id,
        label: f.abr ? `${Math.round(f.abr)} kbps` : (f.format_note || 'Audio'),
        ext: (f.ext || 'm4a').toUpperCase(),
        rawExt: f.ext || 'm4a',
        abr: f.abr || 0,
        sizeBytes,
        isAudioOnly: true,
        isDirect: false,
        codec: f.acodec,
      });
    } else {
      moreFormats.push({
        id: `m-${f.format_id}`,
        formatId: f.format_id,
        label: f.format_note || f.resolution || f.format_id,
        ext: (f.ext || 'mp4').toUpperCase(),
        rawExt: f.ext || 'mp4',
        sizeBytes,
        isAudioOnly: false,
        isDirect: false,
        codec: f.vcodec || f.acodec || null,
      });
    }
  }

  const videoFormats = Array.from(videoByHeight.values())
    .sort((a, b) => b.height - a.height)
    .map(({ _score, ...rest }) => rest);

  // Add convenient MP3 conversion option if audio exists
  if (audioFormats.length > 0) {
    audioFormats.sort((a, b) => (b.abr || 0) - (a.abr || 0));
    const bestAudio = audioFormats[0];
    audioFormats.unshift({
      id: 'a-mp3-best',
      formatId: 'bestaudio/best',
      convertToAudio: 'mp3',
      label: 'Best Audio (MP3)',
      ext: 'MP3',
      rawExt: 'mp3',
      abr: bestAudio.abr,
      sizeBytes: bestAudio.sizeBytes,
      isAudioOnly: true,
      isDirect: false,
      codec: 'mp3',
    });
  }

  // Fallback if extractor returned a single top-level format
  if (videoFormats.length === 0 && audioFormats.length === 0 && info.url) {
    moreFormats.push({
      id: 'best',
      formatId: 'best',
      label: info.resolution || 'Best Available',
      ext: (info.ext || 'mp4').toUpperCase(),
      rawExt: info.ext || 'mp4',
      sizeBytes: info.filesize || info.filesize_approx || null,
      isAudioOnly: false,
      isDirect: false,
      codec: info.vcodec || null,
    });
  }

  return { videoFormats, audioFormats, moreFormats };
}

async function extractMediaInfo(rawUrl) {
  await validateRemoteUrl(rawUrl);
  const cleanUrl = rawUrl.trim();

  // First try yt-dlp for rich media sites
  try {
    const info = await extractWithYtDlp(cleanUrl);
    // If yt-dlp returns generic direct file without formats, probe headers too
    const { videoFormats, audioFormats, moreFormats } = buildFormatOptions(info);
    return {
      url: cleanUrl,
      isDirect: false,
      title: info.title || 'Untitled Media',
      source: getSourceName(cleanUrl, info.extractor_key),
      thumbnail: info.thumbnail || null,
      duration: typeof info.duration === 'number' ? Math.round(info.duration) : null,
      videoFormats,
      audioFormats,
      moreFormats,
    };
  } catch (ytErr) {
    // Fall back to direct HTTP probe for regular file URLs
    try {
      return await probeDirectUrl(cleanUrl);
    } catch (directErr) {
      throw new Error(ytErr.message || directErr.message || 'Could not extract media from this URL.');
    }
  }
}

module.exports = {
  extractMediaInfo,
  resolveBinaryPath,
};
