const DOWNLOAD_TARGETS = {
  '/download/windows': {
    url: 'https://github.com/narotechindia-code/Crabbiq/releases/latest/download/CRABBIQ-Setup-x64.exe',
    filename: 'CRABBIQ-Setup-x64.exe',
    type: 'application/vnd.microsoft.portable-executable',
  },
  '/download/portable': {
    url: 'https://github.com/narotechindia-code/Crabbiq/releases/latest/download/CRABBIQ-Portable-x64.zip',
    filename: 'CRABBIQ-Portable-x64.zip',
    type: 'application/zip',
  },
  '/download/android': {
    url: 'https://github.com/narotechindia-code/Crabbiq/releases/latest/download/CRABBIQ-android-release.apk',
    filename: 'CRABBIQ-android-release.apk',
    type: 'application/vnd.android.package-archive',
  },
  '/download/android-debug': {
    url: 'https://github.com/narotechindia-code/Crabbiq/releases/latest/download/CRABBIQ-android-debug.apk',
    filename: 'CRABBIQ-android-debug.apk',
    type: 'application/vnd.android.package-archive',
  },
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const target = DOWNLOAD_TARGETS[url.pathname];

    if (target) {
      const upstream = await fetch(target.url, {
        method: request.method === 'HEAD' ? 'HEAD' : 'GET',
        redirect: 'follow',
        headers: { 'User-Agent': 'CRABBIQ-Downloader/1.0' },
      });

      if (!upstream.ok) {
        return new Response('Release asset temporarily unavailable.', { status: 502 });
      }

      const headers = new Headers();
      headers.set('Content-Type', target.type);
      headers.set('Content-Disposition', `attachment; filename="${target.filename}"`);
      const len = upstream.headers.get('content-length');
      if (len) headers.set('Content-Length', len);
      headers.set('Cache-Control', 'public, max-age=300');

      return new Response(request.method === 'HEAD' ? null : upstream.body, {
        status: 200,
        headers,
      });
    }

    return env.ASSETS.fetch(request);
  },
};
