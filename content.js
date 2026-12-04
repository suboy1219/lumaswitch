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
  const REGION_ATTRIBUTE = 'data-lumaswitch-region';
  const REGION_MIN_AREA_RATIO = 0.03;
  const REGION_MAX_AREA_RATIO = 0.7;
  const REGION_MIN_SIDE = 48;
  const REGION_TOPLEFT_MIN_AREA = 6000;
  const REGION_TOPLEFT_MAX_WIDTH_RATIO = 0.6;
  const REGION_TOPLEFT_MAX_HEIGHT_RATIO = 0.2;
  const REGION_TOPLEFT_MIN_ASPECT_RATIO = 1.5;
  const REGION_PURITY_THRESHOLD = 0.62;
  const REGION_SCAN_DELAYS = [0, 250, 800, 1800, 3500, 6500];
  const REGION_OBSERVE_DURATION = 12000;
  const MEDIA_BACKGROUND_ATTRIBUTE = 'data-lumaswitch-media-background';
  const MEDIA_BACKDROP_ATTRIBUTE = 'data-lumaswitch-media-backdrop';
  const MEDIA_LAYER_ATTRIBUTE = 'data-lumaswitch-media-layer';
  const PSEUDO_BEFORE_ATTRIBUTE = 'data-lumaswitch-pseudo-before';
  const PSEUDO_AFTER_ATTRIBUTE = 'data-lumaswitch-pseudo-after';
  const MEDIA_MIN_AREA_RATIO = 0.02;
  const MEDIA_BACKDROP_SIZE_RATIO = 0.8;
  const MEDIA_SCAN_DELAYS = [80, 400, 1200, 2800, 5600];
  const MEDIA_OBSERVE_DURATION = 15000;
  const MEDIA_EXCLUDED_TAGS = new Set([
    'SCRIPT',
    'STYLE',
    'LINK',
    'META',
    'TITLE',
    'HEAD',
    'IMG',
    'VIDEO',
    'CANVAS',
    'IFRAME',
    'EMBED',
    'OBJECT',
    'INPUT',
    'TEXTAREA',
    'SELECT',
    'BUTTON'
  ]);

  let settings = null;
  let initError = null;
  let naturalTheme = null;
  let appliedInverted = false;
  let colorContext = null;
  let regionElements = new Set();
  let regionNeeded = false;
  let regionScanTimer = null;
  let regionMutationTimer = null;
  let regionObserver = null;
  let regionObserverStopTimer = null;
  let regionDelayTimers = [];
  let lastRegionScanAt = 0;
  let mediaBackgroundElements = new Set();
  let mediaNeeded = false;
  let mediaScanTimer = null;
  let mediaMutationTimer = null;
  let mediaObserver = null;
  let mediaObserverStopTimer = null;
  let mediaDelayTimers = [];
  let mediaBackdrop = null;
  let pseudoBeforeElements = new Set();
  let pseudoAfterElements = new Set();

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

  function regionPolarity(color) {
    if (!color || color.a < 0.7) {
      return null;
    }
    const luminance = relativeLuminance(color);
    if (luminance <= 0.34) {
      return 'dark';
    }
    if (luminance >= 0.55) {
      return 'light';
    }
    return null;
  }

  function matchesSafe(element, selector) {
    try {
      return typeof element.matches === 'function' && element.matches(selector);
    } catch {
      return false;
    }
  }

  function isInOpenTopLayer(element) {
    if (document.fullscreenElement && document.fullscreenElement.contains(element)) {
      return true;
    }

    let current = element;
    while (current && current.nodeType === Node.ELEMENT_NODE) {
      if (matchesSafe(current, ':modal') || matchesSafe(current, ':popover-open')) {
        return true;
      }
      current = current.parentElement;
    }
    return false;
  }

  function visibleRect(rect, width, height) {
    const left = Math.max(0, rect.left);
    const top = Math.max(0, rect.top);
    const right = Math.min(width, rect.right);
    const bottom = Math.min(height, rect.bottom);
    if (right - left < 1 || bottom - top < 1) {
      return null;
    }
    return {
      left,
      top,
      right,
      bottom,
      width: right - left,
      height: bottom - top,
      area: (right - left) * (bottom - top)
    };
  }

  function findSurfaceAt(x, y) {
    let stack;
    try {
      stack = document.elementsFromPoint(x, y);
    } catch {
      return null;
    }

    for (const element of stack) {
      if (!(element instanceof Element) ||
          element === document.documentElement ||
          element === document.body) {
        continue;
      }

      const tag = element.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'LINK' ||
          tag === 'META' || tag === 'TITLE' || tag === 'HEAD') {
        continue;
      }

      if (isInOpenTopLayer(element)) {
        return { polarity: null, element: null };
      }

      const style = getComputedStyle(element);
      if (style.visibility === 'hidden' || style.display === 'none') {
        continue;
      }

      const background = parseColorString(style.backgroundColor);
      if (!background || background.a < 0.7) {
        if (style.backgroundImage && style.backgroundImage !== 'none') {
          return { polarity: null, element: null };
        }
        continue;
      }

      const polarity = regionPolarity(background);
      return polarity
        ? { polarity, element, background }
        : { polarity: null, element: null };
    }

    return null;
  }

  function samplePageSurfaces() {
    const width = document.documentElement.clientWidth || window.innerWidth;
    const height = document.documentElement.clientHeight || window.innerHeight;
    if (width < 200 || height < 200) {
      return { samples: [], width, height };
    }

    const xRatios = [0.008, 0.04, 0.12, 0.3, 0.5, 0.7, 0.88, 0.96, 0.992];
    const yRatios = [0.04, 0.16, 0.3, 0.5, 0.7, 0.84, 0.96];
    const samples = [];

    for (const yRatio of yRatios) {
      const y = Math.min(height - 2, Math.max(1, Math.round(height * yRatio)));
      for (const xRatio of xRatios) {
        const x = Math.min(width - 2, Math.max(1, Math.round(width * xRatio)));
        const surface = findSurfaceAt(x, y);
        samples.push({
          x,
          y,
          polarity: surface?.polarity || null,
          element: surface?.element || null
        });
      }
    }

    return { samples, width, height };
  }

  function regionPurity(elementRect, polarity, samples) {
    let same = 0;
    let opposite = 0;

    for (const sample of samples) {
      if (!sample.polarity ||
          sample.x < elementRect.left || sample.x > elementRect.right ||
          sample.y < elementRect.top || sample.y > elementRect.bottom) {
        continue;
      }
      if (sample.polarity === polarity) {
        same += 1;
      } else {
        opposite += 1;
      }
    }

    const known = same + opposite;
    return {
      known,
      ratio: known > 0 ? same / known : 0
    };
  }

  function isTopLeftBanner(visible, width, height) {
    return visible.left <= 1 &&
      visible.top <= 1 &&
      visible.width >= visible.height * REGION_TOPLEFT_MIN_ASPECT_RATIO &&
      visible.width <= width * REGION_TOPLEFT_MAX_WIDTH_RATIO &&
      visible.height <= height * REGION_TOPLEFT_MAX_HEIGHT_RATIO;
  }

  function regionMinimumArea(visible, width, height) {
    const defaultMinimum = width * height * REGION_MIN_AREA_RATIO;
    return isTopLeftBanner(visible, width, height)
      ? Math.min(defaultMinimum, REGION_TOPLEFT_MIN_AREA)
      : defaultMinimum;
  }

  function findRegionCandidates(targetPolarity) {
    const { samples, width, height } = samplePageSurfaces();
    const viewportArea = width * height;
    const elements = new Map();

    for (const sample of samples) {
      if (!sample.element) {
        continue;
      }
      const record = elements.get(sample.element) || { element: sample.element, hits: 0 };
      record.hits += 1;
      elements.set(sample.element, record);
    }

    const candidates = [];
    for (const { element } of elements.values()) {
      const tag = element.tagName;
      if (tag === 'HTML' || tag === 'BODY' || tag === 'IMG' || tag === 'VIDEO' ||
          tag === 'CANVAS' || tag === 'IFRAME' || tag === 'EMBED' ||
          tag === 'OBJECT' || tag === 'SVG') {
        continue;
      }
      if (isInOpenTopLayer(element)) {
        continue;
      }

      const rect = element.getBoundingClientRect();
      const visible = visibleRect(rect, width, height);
      const minimumArea = visible
        ? regionMinimumArea(visible, width, height)
        : 0;
      if (!visible ||
          visible.width < REGION_MIN_SIDE ||
          visible.height < REGION_MIN_SIDE ||
          visible.area < minimumArea ||
          visible.area > viewportArea * REGION_MAX_AREA_RATIO) {
        continue;
      }

      const style = getComputedStyle(element);
      const background = parseColorString(style.backgroundColor);
      if (!background || background.a < 0.7 || regionPolarity(background) !== targetPolarity) {
        continue;
      }
      if (Number.parseFloat(style.opacity) < 0.5) {
        continue;
      }

      const purity = regionPurity(visible, targetPolarity, samples);
      if (purity.known < 2 || purity.ratio < REGION_PURITY_THRESHOLD) {
        continue;
      }

      candidates.push({
        element,
        area: visible.area,
        ratio: purity.ratio
      });
    }

    candidates.sort((a, b) => b.area - a.area);

    const selected = [];
    for (const candidate of candidates) {
      const overlaps = selected.some((entry) => {
        return entry.element === candidate.element ||
          entry.element.contains(candidate.element);
      });
      if (!overlaps) {
        selected.push(candidate);
      }
      if (selected.length >= 6) {
        break;
      }
    }

    return selected.map((entry) => entry.element);
  }

  function applyRegionMarks(elements) {
    const next = new Set(elements.filter((element) => element?.isConnected));

    for (const element of regionElements) {
      if (!next.has(element) || !element.isConnected) {
        element.removeAttribute(REGION_ATTRIBUTE);
      }
    }

    for (const element of next) {
      if (!element.hasAttribute(REGION_ATTRIBUTE)) {
        element.setAttribute(REGION_ATTRIBUTE, 'true');
      }
    }

    regionElements = next;
    if (mediaNeeded) {
      scheduleMediaScan(120);
    }
  }

  function clearRegionMarks() {
    for (const element of regionElements) {
      if (element.isConnected) {
        element.removeAttribute(REGION_ATTRIBUTE);
      }
    }
    regionElements = new Set();

    for (const element of document.querySelectorAll(`[${REGION_ATTRIBUTE}]`)) {
      element.removeAttribute(REGION_ATTRIBUTE);
    }
  }

  function stopRegionEngine() {
    regionNeeded = false;
    window.clearTimeout(regionScanTimer);
    window.clearTimeout(regionMutationTimer);
    regionScanTimer = null;
    regionMutationTimer = null;

    for (const timer of regionDelayTimers) {
      window.clearTimeout(timer);
    }
    regionDelayTimers = [];

    window.clearTimeout(regionObserverStopTimer);
    regionObserverStopTimer = null;

    if (regionObserver) {
      regionObserver.disconnect();
      regionObserver = null;
    }

    clearRegionMarks();
  }

  function scheduleRegionScan(delay = 0) {
    if (!regionNeeded) {
      return;
    }
    window.clearTimeout(regionScanTimer);
    regionScanTimer = window.setTimeout(runRegionScan, Math.max(0, delay));
  }

  function runRegionScan() {
    regionScanTimer = null;
    if (!IS_TOP_FRAME || !regionNeeded || !appliedInverted) {
      return;
    }

    const now = Date.now();
    const wait = 900 - (now - lastRegionScanAt);
    if (wait > 0) {
      scheduleRegionScan(wait);
      return;
    }
    lastRegionScanAt = now;

    const target = document.documentElement.getAttribute('data-lumaswitch-target');
    if (target !== 'dark' && target !== 'light') {
      applyRegionMarks([]);
      return;
    }

    try {
      applyRegionMarks(findRegionCandidates(target));
    } catch {
      applyRegionMarks([]);
    }
  }

  function startRegionEngine() {
    stopRegionEngine();
    if (!IS_TOP_FRAME || !appliedInverted || !settings?.smartRegions || !document.documentElement) {
      return;
    }

    regionNeeded = true;
    lastRegionScanAt = 0;

    for (const delay of REGION_SCAN_DELAYS) {
      regionDelayTimers.push(window.setTimeout(() => {
        scheduleRegionScan(0);
      }, delay));
    }

    regionObserver = new MutationObserver(() => {
      if (!regionNeeded) {
        return;
      }
      window.clearTimeout(regionMutationTimer);
      regionMutationTimer = window.setTimeout(() => {
        scheduleRegionScan(250);
      }, 320);
    });

    regionObserver.observe(document.documentElement, {
      childList: true,
      subtree: true
    });

    regionObserverStopTimer = window.setTimeout(() => {
      if (regionObserver) {
        regionObserver.disconnect();
        regionObserver = null;
      }
    }, REGION_OBSERVE_DURATION);
  }

  function hasUrlBackground(style) {
    const value = style?.backgroundImage;
    if (typeof style?.backgroundClip === 'string' &&
        style.backgroundClip.includes('text')) {
      return false;
    }
    return typeof value === 'string' &&
      value !== 'none' &&
      /url\(/i.test(value);
  }

  function isDecorativePseudoContent(value) {
    if (!value) {
      return false;
    }
    const normalized = value.trim();
    return normalized === 'none' ||
      normalized === 'normal' ||
      /^(["'])\s*\1$/.test(normalized) ||
      /^url\(/i.test(normalized);
  }

  function hasVisibleContent(element) {
    if (element.querySelector(
      'input, textarea, select, button, a[href], iframe, ' +
      '[contenteditable="true"], [role="button"]'
    )) {
      return true;
    }

    let text = '';
    try {
      text = element.innerText || '';
    } catch {
      text = '';
    }
    if (!text) {
      text = element.textContent || '';
    }
    return text.trim().length > 0;
  }

  function collectBackgroundCandidates(width, height) {
    const xRatios = [0.02, 0.12, 0.28, 0.5, 0.72, 0.88, 0.98];
    const yRatios = [0.03, 0.16, 0.32, 0.5, 0.68, 0.84, 0.97];
    const records = new Map();
    const pseudoCandidates = [];
    const styleCache = new Map();
    const rectCache = new Map();
    const pseudoChecked = new Set();
    const pseudoMinimumArea = Math.max(16000, width * height * 0.01);

    const styleFor = (element) => {
      let style = styleCache.get(element);
      if (!style) {
        style = getComputedStyle(element);
        styleCache.set(element, style);
      }
      return style;
    };
    const rectFor = (element) => {
      let rect = rectCache.get(element);
      if (!rect) {
        rect = element.getBoundingClientRect();
        rectCache.set(element, rect);
      }
      return rect;
    };

    for (const yRatio of yRatios) {
      const y = Math.min(height - 2, Math.max(1, Math.round(height * yRatio)));
      for (const xRatio of xRatios) {
        const x = Math.min(width - 2, Math.max(1, Math.round(width * xRatio)));
        let stack;
        try {
          stack = document.elementsFromPoint(x, y);
        } catch {
          continue;
        }

        let depth = 0;
        for (const element of stack) {
          if (!(element instanceof Element)) {
            continue;
          }
          const currentDepth = depth;
          depth += 1;

          if (element.hasAttribute(MEDIA_LAYER_ATTRIBUTE)) {
            continue;
          }
          if (element !== document.body &&
              element !== document.documentElement &&
              MEDIA_EXCLUDED_TAGS.has(element.tagName)) {
            continue;
          }

          const style = styleFor(element);
          if (style.display === 'none' ||
              style.visibility === 'hidden' ||
              Number.parseFloat(style.opacity) < 0.05) {
            continue;
          }

          const visible = visibleRect(rectFor(element), width, height);
          if (!visible) {
            continue;
          }

          if (hasUrlBackground(style)) {
            const existing = records.get(element);
            if (existing) {
              existing.rank = Math.min(existing.rank, currentDepth);
              existing.area = Math.max(existing.area, visible.area);
              existing.visible = visible;
            } else {
              records.set(element, {
                element,
                rank: currentDepth,
                area: visible.area,
                visible
              });
            }
          }

          if (!pseudoChecked.has(element) && visible.area >= pseudoMinimumArea) {
            pseudoChecked.add(element);
            for (const [pseudo, name] of [['::before', 'before'], ['::after', 'after']]) {
              const pseudoStyle = getComputedStyle(element, pseudo);
              if (pseudoStyle.display === 'none' ||
                  pseudoStyle.visibility === 'hidden' ||
                  Number.parseFloat(pseudoStyle.opacity) < 0.05 ||
                  !isDecorativePseudoContent(pseudoStyle.content) ||
                  !hasUrlBackground(pseudoStyle)) {
                continue;
              }
              pseudoCandidates.push({
                element,
                pseudo: name
              });
            }
          }
        }
      }
    }

    const rootCandidates = [
      { element: document.body, rank: 999 },
      { element: document.documentElement, rank: 1000 }
    ];
    for (const { element, rank } of rootCandidates) {
      if (!element || records.has(element)) {
        continue;
      }
      const style = getComputedStyle(element);
      if (!hasUrlBackground(style)) {
        continue;
      }
      records.set(element, {
        element,
        rank,
        area: width * height,
        visible: {
          left: 0,
          top: 0,
          right: width,
          bottom: height,
          width,
          height,
          area: width * height
        }
      });
    }

    return {
      records: Array.from(records.values()),
      pseudoCandidates
    };
  }

  function pickBackdropCandidate(records, width, height) {
    const candidates = records.filter(({ element, visible }) => {
      if (!element?.isConnected) {
        return false;
      }
      if (element.hasAttribute(MEDIA_BACKGROUND_ATTRIBUTE)) {
        return false;
      }
      if (element === document.body || element === document.documentElement) {
        return true;
      }
      return visible.width >= width * MEDIA_BACKDROP_SIZE_RATIO &&
        visible.height >= height * MEDIA_BACKDROP_SIZE_RATIO;
    });

    candidates.sort((a, b) => a.rank - b.rank || b.area - a.area);
    return candidates[0]?.element || null;
  }

  function isUsableBackdropSource(source, width, height) {
    if (!source?.isConnected || !document.body) {
      return false;
    }
    if (source === document.body || source === document.documentElement) {
      return true;
    }
    const visible = visibleRect(source.getBoundingClientRect(), width, height);
    return Boolean(visible &&
      visible.width >= width * MEDIA_BACKDROP_SIZE_RATIO &&
      visible.height >= height * MEDIA_BACKDROP_SIZE_RATIO);
  }

  function clearBackdropProxy() {
    const backdrop = mediaBackdrop;
    mediaBackdrop = null;
    if (!backdrop) {
      return;
    }

    if (backdrop.layer?.isConnected) {
      backdrop.layer.remove();
    }

    const source = backdrop.source;
    if (!source || !source.isConnected) {
      return;
    }

    const saved = backdrop.saved;
    if (saved &&
        source.style.getPropertyValue('background-image') === 'none' &&
        source.style.getPropertyPriority('background-image') === 'important') {
      if (saved.value) {
        source.style.setProperty('background-image', saved.value, saved.priority || '');
      } else {
        source.style.removeProperty('background-image');
      }
    }
    source.removeAttribute(MEDIA_BACKDROP_ATTRIBUTE);
  }

  function applyBackdropProxy(source) {
    if (!source || !document.body) {
      clearBackdropProxy();
      return;
    }
    if (mediaBackdrop?.source === source &&
        mediaBackdrop.layer?.isConnected &&
        source.isConnected) {
      return;
    }

    clearBackdropProxy();

    const style = getComputedStyle(source);
    if (!hasUrlBackground(style)) {
      return;
    }

    const saved = {
      value: source.style.getPropertyValue('background-image'),
      priority: source.style.getPropertyPriority('background-image')
    };

    const layer = document.createElement('lumaswitch-media-layer');
    layer.setAttribute(MEDIA_LAYER_ATTRIBUTE, 'true');
    layer.setAttribute('aria-hidden', 'true');

    const backgroundProperties = [
      'background-image',
      'background-position',
      'background-size',
      'background-repeat',
      'background-origin',
      'background-clip',
      'background-attachment',
      'background-blend-mode'
    ];
    for (const property of backgroundProperties) {
      const value = style.getPropertyValue(property);
      if (value) {
        layer.style.setProperty(property, value, 'important');
      }
    }

    source.setAttribute(MEDIA_BACKDROP_ATTRIBUTE, 'true');
    source.style.setProperty('background-image', 'none', 'important');

    const host = source === document.documentElement ? document.body : source;
    host.appendChild(layer);
    mediaBackdrop = { source, layer, saved };
  }

  function applyMediaMarks(elements) {
    const next = new Set(elements.filter((element) => element?.isConnected));

    for (const element of mediaBackgroundElements) {
      if (!next.has(element) || !element.isConnected) {
        element.removeAttribute(MEDIA_BACKGROUND_ATTRIBUTE);
      }
    }

    for (const element of next) {
      if (!element.hasAttribute(MEDIA_BACKGROUND_ATTRIBUTE)) {
        element.setAttribute(MEDIA_BACKGROUND_ATTRIBUTE, 'true');
      }
    }

    mediaBackgroundElements = next;
  }

  function clearMediaMarks() {
    for (const element of mediaBackgroundElements) {
      if (element.isConnected) {
        element.removeAttribute(MEDIA_BACKGROUND_ATTRIBUTE);
      }
    }
    mediaBackgroundElements = new Set();

    for (const element of document.querySelectorAll(`[${MEDIA_BACKGROUND_ATTRIBUTE}]`)) {
      element.removeAttribute(MEDIA_BACKGROUND_ATTRIBUTE);
    }
  }

  function syncPseudoMarks(current, nextElements, attribute) {
    const next = new Set(nextElements.filter((element) => element?.isConnected));

    for (const element of current) {
      if (!next.has(element) || !element.isConnected) {
        element.removeAttribute(attribute);
      }
    }

    for (const element of next) {
      if (!element.hasAttribute(attribute)) {
        element.setAttribute(attribute, 'true');
      }
    }

    return next;
  }

  function applyPseudoMarks(beforeElements, afterElements) {
    pseudoBeforeElements = syncPseudoMarks(
      pseudoBeforeElements,
      beforeElements,
      PSEUDO_BEFORE_ATTRIBUTE
    );
    pseudoAfterElements = syncPseudoMarks(
      pseudoAfterElements,
      afterElements,
      PSEUDO_AFTER_ATTRIBUTE
    );
  }

  function clearPseudoMarks() {
    for (const element of pseudoBeforeElements) {
      if (element.isConnected) {
        element.removeAttribute(PSEUDO_BEFORE_ATTRIBUTE);
      }
    }
    for (const element of pseudoAfterElements) {
      if (element.isConnected) {
        element.removeAttribute(PSEUDO_AFTER_ATTRIBUTE);
      }
    }
    pseudoBeforeElements = new Set();
    pseudoAfterElements = new Set();

    for (const element of document.querySelectorAll(`[${PSEUDO_BEFORE_ATTRIBUTE}]`)) {
      element.removeAttribute(PSEUDO_BEFORE_ATTRIBUTE);
    }
    for (const element of document.querySelectorAll(`[${PSEUDO_AFTER_ATTRIBUTE}]`)) {
      element.removeAttribute(PSEUDO_AFTER_ATTRIBUTE);
    }
  }

  function stopMediaEngine() {
    mediaNeeded = false;
    window.clearTimeout(mediaScanTimer);
    window.clearTimeout(mediaMutationTimer);
    mediaScanTimer = null;
    mediaMutationTimer = null;

    for (const timer of mediaDelayTimers) {
      window.clearTimeout(timer);
    }
    mediaDelayTimers = [];

    window.clearTimeout(mediaObserverStopTimer);
    mediaObserverStopTimer = null;

    if (mediaObserver) {
      mediaObserver.disconnect();
      mediaObserver = null;
    }

    clearMediaMarks();
    clearPseudoMarks();
    clearBackdropProxy();
  }

  function scheduleMediaScan(delay = 0) {
    if (!mediaNeeded) {
      return;
    }
    window.clearTimeout(mediaScanTimer);
    mediaScanTimer = window.setTimeout(runMediaScan, Math.max(0, delay));
  }

  function runMediaScan() {
    mediaScanTimer = null;
    if (!IS_TOP_FRAME ||
        !mediaNeeded ||
        !appliedInverted ||
        !settings?.preserveMedia ||
        !document.documentElement ||
        !document.body) {
      return;
    }

    const width = document.documentElement.clientWidth || window.innerWidth;
    const height = document.documentElement.clientHeight || window.innerHeight;
    if (width < 200 || height < 200) {
      return;
    }

    const { records, pseudoCandidates } = collectBackgroundCandidates(width, height);
    const detectedBackdrop = pickBackdropCandidate(records, width, height);
    const currentBackdrop = mediaBackdrop?.source;
    const backdrop = detectedBackdrop ||
      (isUsableBackdropSource(currentBackdrop, width, height) ? currentBackdrop : null);
    applyBackdropProxy(backdrop);

    const minimumArea = Math.max(24000, width * height * MEDIA_MIN_AREA_RATIO);
    const candidates = [];
    for (const record of records) {
      const element = record.element;
      if (element === backdrop ||
          !element.isConnected ||
          MEDIA_EXCLUDED_TAGS.has(element.tagName) ||
          record.visible.width < 48 ||
          record.visible.height < 48 ||
          record.visible.area < minimumArea ||
          element.closest(`[${REGION_ATTRIBUTE}]`) ||
          element.querySelector(`[${REGION_ATTRIBUTE}]`) ||
          (backdrop && element.contains(backdrop)) ||
          hasVisibleContent(element)) {
        continue;
      }
      candidates.push(record);
    }

    candidates.sort((a, b) => b.visible.area - a.visible.area);

    const selected = [];
    for (const { element } of candidates) {
      if (selected.some((chosen) => chosen.contains(element))) {
        continue;
      }
      selected.push(element);
      if (selected.length >= 24) {
        break;
      }
    }

    applyMediaMarks(selected);

    const pseudoBefore = [];
    const pseudoAfter = [];
    const seenBefore = new Set();
    const seenAfter = new Set();
    for (const { element, pseudo } of pseudoCandidates) {
      if (!element.isConnected ||
          element.closest(`[${REGION_ATTRIBUTE}], [${MEDIA_BACKGROUND_ATTRIBUTE}]`)) {
        continue;
      }
      const seen = pseudo === 'before' ? seenBefore : seenAfter;
      if (seen.has(element)) {
        continue;
      }
      seen.add(element);
      if (pseudo === 'before') {
        pseudoBefore.push(element);
      } else {
        pseudoAfter.push(element);
      }
    }
    applyPseudoMarks(pseudoBefore, pseudoAfter);
  }

  function startMediaEngine() {
    stopMediaEngine();
    if (!IS_TOP_FRAME ||
        !appliedInverted ||
        !settings?.preserveMedia ||
        !document.documentElement) {
      return;
    }

    mediaNeeded = true;

    for (const delay of MEDIA_SCAN_DELAYS) {
      mediaDelayTimers.push(window.setTimeout(() => {
        scheduleMediaScan(0);
      }, delay));
    }

    mediaObserver = new MutationObserver(() => {
      if (!mediaNeeded) {
        return;
      }
      window.clearTimeout(mediaMutationTimer);
      mediaMutationTimer = window.setTimeout(() => {
        scheduleMediaScan(320);
      }, 320);
    });

    mediaObserver.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'style']
    });

    mediaObserverStopTimer = window.setTimeout(() => {
      if (mediaObserver) {
        mediaObserver.disconnect();
        mediaObserver = null;
      }
    }, MEDIA_OBSERVE_DURATION);
  }

  function clearAppliedTheme() {
    stopRegionEngine();
    stopMediaEngine();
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
    if (!IS_TOP_FRAME || !settings || !document.documentElement) {
      return;
    }

    stopRegionEngine();
    stopMediaEngine();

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

    if (shouldInvert && settings.smartRegions) {
      startRegionEngine();
    }
    if (shouldInvert && settings.preserveMedia) {
      startMediaEngine();
    }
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
      smartRegions: settings ? settings.smartRegions : null,
      regionCount: regionElements.size,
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
    if (!IS_TOP_FRAME) {
      return;
    }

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
    if (!IS_TOP_FRAME ||
        areaName !== 'sync' ||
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

  window.addEventListener('resize', () => {
    if (regionNeeded) {
      scheduleRegionScan(350);
    }
    if (mediaNeeded) {
      scheduleMediaScan(350);
    }
  }, { passive: true });

  window.addEventListener('scroll', () => {
    if (mediaNeeded) {
      scheduleMediaScan(350);
    }
  }, { passive: true });

  window.addEventListener('pageshow', () => {
    if (regionNeeded) {
      scheduleRegionScan(150);
    }
    if (mediaNeeded) {
      scheduleMediaScan(150);
    }
  }, { passive: true });

  document.addEventListener('visibilitychange', () => {
    if (regionNeeded && document.visibilityState === 'visible') {
      scheduleRegionScan(150);
    }
    if (mediaNeeded && document.visibilityState === 'visible') {
      scheduleMediaScan(150);
    }
  });

  initialize().catch((error) => {
    initError = error instanceof Error ? error.message : String(error);
  });
})();
