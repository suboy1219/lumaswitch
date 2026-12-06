/* Shared by extension pages; checks run only after the user clicks. */
(function (root) {
  'use strict';
  const PROJECT_URL = 'https://github.com/suboy1219/lumaswitch';
  const API_URL = 'https://api.github.com/repos/suboy1219/lumaswitch/releases/latest';

  function parseVersion(value) {
    const match = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:\.(0|[1-9]\d*))?(?:\+[\da-z.-]+)?$/i.exec(String(value).trim());
    if (!match) throw new Error('无法识别版本号');
    const parts = match.slice(1, 5).map((part) => Number(part || 0));
    if (!parts.every(Number.isSafeInteger)) throw new Error('版本号过大');
    return parts;
  }

  function releaseResult(release, currentVersion) {
    if (!release || typeof release !== 'object' || Array.isArray(release)) {
      throw new Error('发布信息格式无效');
    }
    if (release.draft || release.prerelease) return null;
    const tag = String(release.tag_name || '').trim();
    const latest = parseVersion(tag);
    const current = parseVersion(currentVersion);
    const different = latest.findIndex((part, index) => part !== current[index]);
    return {
      tag,
      isUpdateAvailable: different >= 0 && latest[different] > current[different],
      releaseUrl: `${PROJECT_URL}/releases/tag/${encodeURIComponent(tag)}`
    };
  }

  async function checkForUpdates(currentVersion, fetcher = root.fetch.bind(root), timeoutMs = 10000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetcher(API_URL, {
        signal: controller.signal,
        credentials: 'omit',
        cache: 'no-store',
        headers: { Accept: 'application/vnd.github+json' }
      });
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`GitHub HTTP ${response.status}`);
      const body = await response.text();
      if (body.length > 1024 * 1024) throw new Error('发布信息过大');
      return releaseResult(JSON.parse(body), currentVersion);
    } finally {
      clearTimeout(timer);
    }
  }

  const api = { PROJECT_URL, checkForUpdates, releaseResult };
  root.LumaUpdates = api;
  if (typeof module !== 'undefined') module.exports = api;
})(globalThis);
