(() => {
  'use strict';

  const MODES = Object.freeze(['auto', 'light', 'dark', 'off']);
  const MODE_LABELS = Object.freeze({
    auto: '自动',
    light: '亮色',
    dark: '暗色',
    off: '原色'
  });
  const DEFAULT_SETTINGS = Object.freeze({
    globalMode: 'auto',
    siteModes: Object.freeze({}),
    preserveMedia: true,
    smartRegions: true
  });
  const SETTINGS_KEYS = Object.freeze(['globalMode', 'siteModes', 'preserveMedia', 'smartRegions']);
  const RESTRICTED_HOSTS = new Set([
    'chromewebstore.google.com',
    'chrome.google.com'
  ]);

  let mutationQueue = Promise.resolve();

  function isMode(value) {
    return MODES.includes(value);
  }

  function normalizeMode(value, fallback = 'auto') {
    return isMode(value) ? value : fallback;
  }

  function normalizeSettings(raw) {
    const source = raw && typeof raw === 'object' ? raw : {};
    const siteModes = {};

    if (source.siteModes && typeof source.siteModes === 'object' && !Array.isArray(source.siteModes)) {
      for (const [origin, mode] of Object.entries(source.siteModes)) {
        if (typeof origin === 'string' && origin.length > 0 && origin.length <= 2048 && isMode(mode)) {
          siteModes[origin] = mode;
        }
      }
    }

    return {
      globalMode: isMode(source.globalMode) ? source.globalMode : DEFAULT_SETTINGS.globalMode,
      siteModes,
      preserveMedia: typeof source.preserveMedia === 'boolean'
        ? source.preserveMedia
        : DEFAULT_SETTINGS.preserveMedia,
      smartRegions: typeof source.smartRegions === 'boolean'
        ? source.smartRegions
        : DEFAULT_SETTINGS.smartRegions
    };
  }

  async function getSettings() {
    const raw = await chrome.storage.sync.get(DEFAULT_SETTINGS);
    return normalizeSettings(raw);
  }

  function enqueueMutation(task) {
    const operation = mutationQueue.then(task, task);
    mutationQueue = operation.catch(() => undefined);
    return operation;
  }

  function mutateSettings(mutator) {
    return enqueueMutation(async () => {
      const current = await getSettings();
      const next = normalizeSettings(mutator(current));
      await chrome.storage.sync.set(next);
      return next;
    });
  }

  function updateSettings(patch) {
    return mutateSettings((current) => ({
      ...current,
      ...(patch && typeof patch === 'object' ? patch : {})
    }));
  }

  function setGlobalMode(mode) {
    if (!isMode(mode)) {
      return Promise.reject(new Error('Invalid theme mode.'));
    }

    return mutateSettings((current) => ({
      ...current,
      globalMode: mode
    }));
  }

  function setSiteMode(origin, mode) {
    if (!origin || typeof origin !== 'string') {
      return Promise.reject(new Error('A site origin is required.'));
    }
    if (!isMode(mode)) {
      return Promise.reject(new Error('Invalid theme mode.'));
    }

    return mutateSettings((current) => {
      const siteModes = { ...current.siteModes, [origin]: mode };
      return { ...current, siteModes };
    });
  }

  function clearSiteMode(origin) {
    return mutateSettings((current) => {
      const siteModes = { ...current.siteModes };
      delete siteModes[origin];
      return { ...current, siteModes };
    });
  }

  function clearAllSiteModes() {
    return mutateSettings((current) => ({
      ...current,
      siteModes: {}
    }));
  }

  function resetSettings() {
    return mutateSettings(() => ({
      globalMode: DEFAULT_SETTINGS.globalMode,
      siteModes: {},
      preserveMedia: DEFAULT_SETTINGS.preserveMedia,
      smartRegions: DEFAULT_SETTINGS.smartRegions
    }));
  }

  function getSiteOverride(settings, origin) {
    if (!origin || !settings || !settings.siteModes) {
      return null;
    }
    return Object.prototype.hasOwnProperty.call(settings.siteModes, origin)
      ? settings.siteModes[origin]
      : null;
  }

  function getEffectiveMode(settings, origin) {
    return getSiteOverride(settings, origin) || settings.globalMode;
  }

  function getSystemTheme() {
    if (typeof globalThis.matchMedia === 'function') {
      return globalThis.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    return 'light';
  }

  function resolveMode(mode, systemTheme = getSystemTheme()) {
    if (mode === 'auto') {
      return systemTheme === 'dark' ? 'dark' : 'light';
    }
    return mode === 'off' ? 'off' : normalizeMode(mode, 'light');
  }

  function siteKeyFromUrl(value) {
    try {
      const url = value instanceof URL ? value : new URL(value);
      if (url.protocol === 'http:' || url.protocol === 'https:') {
        return url.origin;
      }
      if (url.protocol === 'file:') {
        return 'file://';
      }
    } catch {
      return null;
    }
    return null;
  }

  function originLabel(origin) {
    if (!origin) {
      return '当前页面';
    }
    if (origin === 'file://') {
      return '本地文件';
    }
    try {
      const url = new URL(origin);
      return url.hostname || origin;
    } catch {
      return origin;
    }
  }

  function displayTargetFromUrl(value) {
    try {
      const url = new URL(value);
      if (url.protocol === 'file:') {
        return '本地文件';
      }
      if (url.protocol === 'http:' || url.protocol === 'https:') {
        return url.hostname || url.origin;
      }
      if (url.protocol === 'chrome:') {
        return 'Chrome 内部页面';
      }
      if (url.protocol === 'edge:') {
        return '浏览器内部页面';
      }
      if (url.protocol === 'chrome-extension:') {
        return '扩展页面';
      }
      return url.protocol.replace(':', '').toUpperCase() || '当前页面';
    } catch {
      return '当前页面';
    }
  }

  function isRestrictedUrl(value) {
    try {
      const url = new URL(value);
      if (url.protocol === 'chrome:' || url.protocol === 'edge:' ||
          url.protocol === 'about:' || url.protocol === 'devtools:' ||
          url.protocol === 'view-source:' || url.protocol === 'chrome-extension:') {
        return true;
      }
      if (RESTRICTED_HOSTS.has(url.hostname) && (
        url.hostname === 'chromewebstore.google.com' ||
        url.pathname.startsWith('/webstore')
      )) {
        return true;
      }
      return false;
    } catch {
      return true;
    }
  }

  globalThis.LumaSwitch = Object.freeze({
    MODES,
    MODE_LABELS,
    DEFAULT_SETTINGS,
    SETTINGS_KEYS,
    isMode,
    normalizeMode,
    normalizeSettings,
    getSettings,
    updateSettings,
    setGlobalMode,
    setSiteMode,
    clearSiteMode,
    clearAllSiteModes,
    resetSettings,
    getSiteOverride,
    getEffectiveMode,
    getSystemTheme,
    resolveMode,
    siteKeyFromUrl,
    originLabel,
    displayTargetFromUrl,
    isRestrictedUrl
  });
})();
