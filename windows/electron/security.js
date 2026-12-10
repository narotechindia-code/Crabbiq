const dns = require('node:dns').promises;
const net = require('node:net');
const path = require('node:path');

const WINDOWS_RESERVED_NAMES = new Set([
  'CON', 'PRN', 'AUX', 'NUL',
  'COM1', 'COM2', 'COM3', 'COM4', 'COM5', 'COM6', 'COM7', 'COM8', 'COM9',
  'LPT1', 'LPT2', 'LPT3', 'LPT4', 'LPT5', 'LPT6', 'LPT7', 'LPT8', 'LPT9',
]);

/**
 * Check whether an IPv4 or IPv6 address is private, loopback, link-local, or reserved.
 */
function isPrivateOrReservedIp(ip) {
  if (!ip) return true;
  // Strip IPv6 zone index if present
  const cleanIp = ip.split('%')[0].toLowerCase();

  // Handle IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1)
  if (cleanIp.startsWith('::ffff:')) {
    const v4 = cleanIp.slice(7);
    if (net.isIPv4(v4)) return isPrivateOrReservedIp(v4);
  }

  if (net.isIPv4(cleanIp)) {
    const parts = cleanIp.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 0 && parts[2] === 0) return true; // 192.0.0.0/24
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmark
    if (a >= 224) return true; // Multicast / reserved
    return false;
  }

  if (net.isIPv6(cleanIp)) {
    if (cleanIp === '::' || cleanIp === '::1') return true;
    if (cleanIp.startsWith('fc') || cleanIp.startsWith('fd')) return true; // Unique local fc00::/7
    if (cleanIp.startsWith('fe8') || cleanIp.startsWith('fe9') || cleanIp.startsWith('fea') || cleanIp.startsWith('feb')) {
      return true; // Link-local fe80::/10
    }
    if (cleanIp.startsWith('ff')) return true; // Multicast
    return false;
  }

  return true;
}

/**
 * Validate URL syntax, protocol (http/https only), and block private/internal networks (SSRF prevention).
 */
async function validateRemoteUrl(rawUrl) {
  if (typeof rawUrl !== 'string') {
    throw new Error('URL must be a string.');
  }
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 4096) {
    throw new Error('Invalid URL length.');
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Invalid URL format.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Unsupported protocol "${parsed.protocol}". Only HTTP and HTTPS are allowed.`);
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!hostname || hostname === 'localhost' || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
    throw new Error('Local or internal network addresses are blocked.');
  }

  if (net.isIP(hostname)) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new Error('Private or reserved IP addresses are blocked.');
    }
    return parsed;
  }

  let records;
  try {
    records = await dns.lookup(hostname, { all: true });
  } catch {
    throw new Error(`Could not resolve hostname: ${hostname}`);
  }

  if (!records || records.length === 0) {
    throw new Error(`No DNS records found for: ${hostname}`);
  }

  for (const rec of records) {
    if (isPrivateOrReservedIp(rec.address)) {
      throw new Error(`Resolved address for ${hostname} is in a blocked private/internal range.`);
    }
  }

  return parsed;
}

/**
 * Quick synchronous URL syntax check (for UI / clipboard pre-filtering).
 */
function isValidHttpUrlSyntax(rawUrl) {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 4096 || /\s/.test(trimmed)) return false;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    const h = u.hostname.toLowerCase();
    if (!h || h === 'localhost' || !h.includes('.')) return false;
    if (net.isIP(h) && isPrivateOrReservedIp(h)) return false;
    return true;
  } catch {
    return false;
  }
}

/**
 * Sanitize a filename to prevent path traversal, control characters, and reserved Windows names.
 */
function sanitizeFilename(name, fallback = 'download') {
  if (typeof name !== 'string' || !name.trim()) return fallback;
  // Strip any directory components
  let base = path.basename(name.replace(/\\/g, '/'));
  // Remove illegal Windows filename characters and control chars
  base = base.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').trim();
  // Remove leading/trailing dots and spaces
  base = base.replace(/^[.\s]+|[.\s]+$/g, '');
  if (!base) base = fallback;

  const ext = path.extname(base);
  const stem = path.basename(base, ext);
  if (WINDOWS_RESERVED_NAMES.has(stem.toUpperCase())) {
    base = `_${stem}${ext}`;
  }

  // Keep filename length reasonable for Windows MAX_PATH
  if (base.length > 180) {
    const safeExt = ext.slice(0, 20);
    base = stem.slice(0, 180 - safeExt.length) + safeExt;
  }
  return base;
}

/**
 * Resolve a target file path strictly within baseDir (prevents path traversal).
 */
function resolveSafeOutputPath(baseDir, fileName) {
  const resolvedBase = path.resolve(baseDir);
  const safeName = sanitizeFilename(fileName);
  const target = path.resolve(resolvedBase, safeName);
  if (target !== resolvedBase && !target.startsWith(resolvedBase + path.sep)) {
    throw new Error('Path traversal detected.');
  }
  return target;
}

module.exports = {
  isPrivateOrReservedIp,
  validateRemoteUrl,
  isValidHttpUrlSyntax,
  sanitizeFilename,
  resolveSafeOutputPath,
};
