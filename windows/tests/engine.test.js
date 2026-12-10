const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  isPrivateOrReservedIp,
  validateRemoteUrl,
  isValidHttpUrlSyntax,
  sanitizeFilename,
  resolveSafeOutputPath,
} = require('../electron/security');
const { CrabbiqDatabase } = require('../electron/db');
const { TokenBucket } = require('../electron/downloadEngine');

async function runTests() {
  console.log('Running CRABBIQ Engine & Security Tests...');

  // 1. Private/Reserved IP checks
  assert.equal(isPrivateOrReservedIp('127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('10.0.0.5'), true);
  assert.equal(isPrivateOrReservedIp('172.16.5.1'), true);
  assert.equal(isPrivateOrReservedIp('192.168.1.10'), true);
  assert.equal(isPrivateOrReservedIp('169.254.169.254'), true);
  assert.equal(isPrivateOrReservedIp('::1'), true);
  assert.equal(isPrivateOrReservedIp('::ffff:127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('8.8.8.8'), false);
  assert.equal(isPrivateOrReservedIp('1.1.1.1'), false);

  // 2. URL validation & SSRF prevention
  await assert.rejects(() => validateRemoteUrl('file:///C:/Windows/win.ini'));
  await assert.rejects(() => validateRemoteUrl('javascript:alert(1)'));
  await assert.rejects(() => validateRemoteUrl('http://localhost:8080/test'));
  await assert.rejects(() => validateRemoteUrl('http://127.0.0.1/secret'));
  await assert.rejects(() => validateRemoteUrl('http://169.254.169.254/latest/meta-data/'));
  await assert.rejects(() => validateRemoteUrl('http://192.168.0.1/'));

  assert.equal(isValidHttpUrlSyntax('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), true);
  assert.equal(isValidHttpUrlSyntax('http://127.0.0.1/test'), false);
  assert.equal(isValidHttpUrlSyntax('not a url'), false);

  // 3. Filename sanitization & path traversal protection
  assert.equal(sanitizeFilename('../../evil<file>:name?.mp4'), 'evil_file__name_.mp4');
  assert.equal(sanitizeFilename('CON.txt'), '_CON.txt');
  assert.equal(sanitizeFilename('NUL'), '_NUL');
  const safePath = resolveSafeOutputPath('C:\\Downloads\\CRABBIQ', '..\\..\\secret.exe');
  assert.equal(safePath, path.resolve('C:\\Downloads\\CRABBIQ', 'secret.exe'));

  // 4. SQLite persistence (settings & downloads survive restart)
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'crabbiq-test-'));
  const dlDir = path.join(tmpDir, 'dl');
  let db = await CrabbiqDatabase.create(tmpDir, dlDir);
  const initialSettings = db.getAllSettings();
  assert.equal(initialSettings.accentColor, '#ED1218');
  assert.equal(initialSettings.theme, 'light');

  db.updateSettings({ accentColor: '#2563EB', speedLimitKbps: 500 });
  db.upsertDownload({
    id: 'test-1',
    url: 'https://example.com/video.mp4',
    title: 'Sample Video',
    source: 'example.com',
    format: 'MP4',
    quality: '1080p',
    fileName: 'Sample Video.mp4',
    saveDir: dlDir,
    filePath: path.join(dlDir, 'Sample Video.mp4'),
    totalBytes: 1024000,
    downloadedBytes: 512000,
    status: 'paused',
    createdAt: Date.now(),
    updatedAt: Date.now(),
  });
  db.close();

  // Reopen DB to verify persistence
  db = await CrabbiqDatabase.create(tmpDir, dlDir);
  const reopenedSettings = db.getAllSettings();
  assert.equal(reopenedSettings.accentColor, '#2563EB');
  assert.equal(reopenedSettings.speedLimitKbps, 500);
  const reopenedDl = db.getDownloadById('test-1');
  assert.equal(reopenedDl.title, 'Sample Video');
  assert.equal(reopenedDl.status, 'paused');
  db.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });

  // 5. TokenBucket speed limiter test
  const bucket = new TokenBucket(50 * 1024); // 50 KB/s
  // Drain initial burst
  await bucket.consume(50 * 1024);
  const t0 = Date.now();
  await bucket.consume(10 * 1024); // 10 KB at 50 KB/s => ~200ms
  const elapsed = Date.now() - t0;
  assert.ok(elapsed >= 150, `Expected >= 150ms throttling, got ${elapsed}ms`);

  console.log('ALL TESTS PASSED!');
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
