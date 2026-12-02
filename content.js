(() => {
  'use strict';

  const shared = globalThis.LumaSwitch;
  if (!shared || globalThis.__LUMASWITCH_CONTENT_LOADED__) {
    return;
  }
  globalThis.__LUMASWITCH_CONTENT_LOADED__ = true;

  const IS_TOP_FRAME = window.top === window;
  const SITE_KEY = shared.siteKeyFromUrl(window.location.href);
  const systemThemeQuery = window.matchMedia('(prefers-color-scheme: dark)');

  let settings = null;
  let initError = null;
  let naturalTheme = null;
  let appliedInverted = false;
  let colorContext = null;

  function getColorContext() {
    if (colorContext) {
      return colorContext;
    }
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    colorContext = canvas.getContext('2d', { willReadFrequently: true });
    return colorContext;
  }

  function parseColorString(value) {
    if (!value) {
      return null;
    }

    let normalized = value.trim();
    try {
      const context = getColorContext();
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = 'rgba(0, 0, 0, 0)';
      context.fillStyle = normalized;
      normalized = String(context.fillStyle);
    } catch {
      normalized = value.trim();
    }

    if (normalized.startsWith('#')) {
      const hex = normalized.slice(1);
      if (hex.length === 3 || hex.length === 4) {
        const parts = [...hex].map((part) => parseInt(part + part, 16));
        return {
          r: parts[0],
          g: parts[1],
          b: parts[2],
          a: hex.length === 4 ? parts[3] / 255 : 1
        };
      }
      if (hex.length === 6 || hex.length === 8) {
        return {
          r: parseInt(hex.slice(0, 2), 16),
          g: parseInt(hex.slice(2, 4), 16),
          b: parseInt(hex.slice(4, 6), 16),
          a: hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1
        };
      }
    }

    const rgbMatch = normalized.match(/^rgba?\((.+)\)$/i);
    if (!rgbMatch) {
      return null;
    }

    const parts = rgbMatch[1].split(/[\s,/]+/).filter(Boolean);
    if (parts.length < 3) {
      return null;
    }

    const channel = (part) => {
      const number = Number.parseFloat(part);
      if (!Number.isFinite(number)) {
        return 0;
      }
      return part.endsWith('%') ? (number / 100) * 255 : number;
    };
    const alphaPart = parts[3];
    const alpha = alphaPart === undefined
      ? 1
      : Math.min(1, Math.max(0, alphaPart.endsWith('%')
        ? Number.parseFloat(alphaPart) / 100
        : Number.parseFloat(alphaPart)));

    return {
      r: Math.min(255, Math.max(0, channel(parts[0]))),
      g: Math.min(255, Math.max(0, channel(parts[1]))),
      b: Math.min(255, Math.max(0, channel(parts[2]))),
      a: Number.isFinite(alpha) ? alpha : 1
    };
  }

  function relativeLuminance(color) {
    const convert = (value) => {
      const channel = value / 255;
      return channel <= 0.03928
        ? channel / 12.92
        : ((channel + 0.055) / 1.055) ** 2.4;
    };
    return (0.2126 * convert(color.r)) +
      (0.7152 * convert(color.g)) +
      (0.0722 * convert(color.b));
  }

  function findNearestBackground(element) {
    let current = element;
    while (current && current.nodeType === Node.ELEMENT_NODE) {
      const background = parseColorString(getComputedStyle(current).backgroundColor);
      if (background && background.a >= 0.6) {
        return background;
      }
      current = current.parentElement;
    }
    return null;
  }

  function detectNaturalTheme() {
    if (!document.body || !document.documentElement) {
      return 'light';
    }

    const width = window.innerWidth;
    const height = window.innerHeight;
    if (width < 2 || height < 2) {
      return 'light';
    }

    const points = [
      [0.5, 0.3],
      [0.18, 0.22],
      [0.82, 0.22],
      [0.5, 0.7],
      [0.18, 0.82],
      [0.82, 0.82]
    ];
    let darkBackgrounds = 0;
    let lightBackgrounds = 0;
    let darkText = 0;
    let lightText = 0;

    for (const [xRatio, yRatio] of points) {
      const x = Math.min(width - 1, Math.max(0, Math.round(width * xRatio)));
      const y = Math.min(height - 1, Math.max(0, Math.round(height * yRatio)));
      const element = document.elementFromPoint(x, y);
      if (!element) {
        continue;
      }

      const background = findNearestBackground(element);
      if (background) {
        if (relativeLuminance(background) < 0.42) {
          darkBackgrounds += 1;
        } else {
          lightBackgrounds += 1;
        }
      }

      const textColor = parseColorString(getComputedStyle(element).color);
      if (textColor && textColor.a >= 0.25) {
        if (relativeLuminance(textColor) > 0.58) {
          darkText += 1;
        } else {
          lightText += 1;
        }
      }
    }

    if (darkBackgrounds + lightBackgrounds >= 2) {
      return darkBackgrounds > lightBackgrounds ? 'dark' : 'light';
    }

    if (darkText + lightText >= 2) {
      return darkText > lightText ? 'dark' : 'light';
    }

    const rootBackground = parseColorString(getComputedStyle(document.documentElement).backgroundColor);
    const bodyBackground = parseColorString(getComputedStyle(document.body).backgroundColor);
    if (rootBackground && rootBackground.a >= 0.6) {
      return relativeLuminance(rootBackground) < 0.42 ? 'dark' : 'light';
    }
    if (bodyBackground && bodyBackground.a >= 0.6) {
      return relativeLuminance(bodyBackground) < 0.42 ? 'dark' : 'light';
    }

    return 'light';
  }

  function clearAppliedTheme() {
    const root = document.documentElement;
    if (!root) {
      return;
    }
    root.removeAttribute('data-lumaswitch-active');
    root.removeAttribute('data-lumaswitch-target');
    root.removeAttribute('data-lumaswitch-inverted');
    root.removeAttribute('data-lumaswitch-natural');
    root.removeAttribute('data-lumaswitch-preserve-media');
    appliedInverted = false;
  }

  function applyTheme() {
    if (!settings || !document.documentElement) {
      return;
    }

    const systemTheme = systemThemeQuery.matches ? 'dark' : 'light';
    const siteMode = shared.getSiteOverride(settings, SITE_KEY);
    const effectiveMode = siteMode || settings.globalMode;
    const resolvedMode = shared.resolveMode(effectiveMode, systemTheme);

    if (resolvedMode === 'off') {
      clearAppliedTheme();
      return;
    }

    naturalTheme = detectNaturalTheme();
    const shouldInvert = naturalTheme !== resolvedMode;
    const root = document.documentElement;

    root.setAttribute('data-lumaswitch-active', 'true');
    root.setAttribute('data-lumaswitch-target', resolvedMode);
    root.setAttribute('data-lumaswitch-natural', naturalTheme);
    root.setAttribute('data-lumaswitch-inverted', shouldInvert ? 'true' : 'false');
    root.setAttribute('data-lumaswitch-preserve-media', settings.preserveMedia ? 'true' : 'false');
    appliedInverted = shouldInvert;
  }

  function buildState() {
    const systemTheme = systemThemeQuery.matches ? 'dark' : 'light';
    const siteMode = settings ? shared.getSiteOverride(settings, SITE_KEY) : null;
    const effectiveMode = settings ? (siteMode || settings.globalMode) : 'auto';
    const resolvedMode = shared.resolveMode(effectiveMode, systemTheme);

    return {
      supported: true,
      initialized: Boolean(settings),
      origin: SITE_KEY,
      pageTitle: document.title || '',
      siteMode,
      effectiveMode,
      resolvedMode,
      globalMode: settings ? settings.globalMode : null,
      preserveMedia: settings ? settings.preserveMedia : null,
      naturalTheme,
      inverted: appliedInverted,
      error: initError
    };
  }

  function waitForBody() {
    return new Promise((resolve) => {
      if (document.body) {
        resolve();
        return;
      }

      let timeoutId = null;
      const observer = new MutationObserver(() => {
        if (document.body) {
          observer.disconnect();
          if (timeoutId !== null) {
            clearTimeout(timeoutId);
          }
          resolve();
        }
      });

      observer.observe(document.documentElement, { childList: true, subtree: true });
      timeoutId = window.setTimeout(() => {
        observer.disconnect();
        resolve();
      }, 5000);
    });
  }

  async function toggleForCurrentSite() {
    if (!SITE_KEY) {
      throw new Error('This page does not support a site-specific theme.');
    }
    if (!settings) {
      settings = await shared.getSettings();
    }

    const currentMode = shared.getEffectiveMode(settings, SITE_KEY);
    const currentResolved = shared.resolveMode(
      currentMode,
      systemThemeQuery.matches ? 'dark' : 'light'
    );
    const nextMode = currentResolved === 'dark' ? 'light' : 'dark';
    settings = await shared.setSiteMode(SITE_KEY, nextMode);
    applyTheme();
    return { ok: true, mode: nextMode, state: buildState() };
  }

  async function initialize() {
    try {
      settings = await shared.getSettings();
    } catch (error) {
      initError = error instanceof Error ? error.message : String(error);
      return;
    }

    await waitForBody();
    applyTheme();
  }

  if (IS_TOP_FRAME) {
    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (message?.type === 'LS_GET_STATE') {
        sendResponse(buildState());
        return false;
      }

      if (message?.type === 'LS_TOGGLE') {
        toggleForCurrentSite()
          .then(sendResponse)
          .catch((error) => sendResponse({
            ok: false,
            error: error instanceof Error ? error.message : String(error)
          }));
        return true;
      }

      return false;
    });
  }

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'sync' ||
        !shared.SETTINGS_KEYS.some((key) => Object.prototype.hasOwnProperty.call(changes, key))) {
      return;
    }

    shared.getSettings()
      .then((nextSettings) => {
        settings = nextSettings;
        if (document.body) {
          applyTheme();
        }
      })
      .catch(() => undefined);
  });

  systemThemeQuery.addEventListener('change', () => {
    if (!settings) {
      return;
    }
    const effectiveMode = shared.getEffectiveMode(settings, SITE_KEY);
    if (effectiveMode === 'auto') {
      applyTheme();
    }
  });

  window.addEventListener('load', () => {
    if (settings && document.body) {
      applyTheme();
    }
  }, { once: true, passive: true });

  initialize().catch((error) => {
    initError = error instanceof Error ? error.message : String(error);
  });
})();
