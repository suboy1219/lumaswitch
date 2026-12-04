(() => {
  'use strict';

  const shared = globalThis.LumaSwitch;
  if (!shared) {
    return;
  }

  const els = {};
  const ui = {
    settings: null,
    settingsError: null,
    tab: null,
    pageState: null,
    supported: false,
    origin: null,
    displayTarget: '当前页面',
    noticeText: '',
    busy: false,
    toastTimer: null,
    toastHideTimer: null
  };

  document.addEventListener('DOMContentLoaded', initialize);

  async function initialize() {
    cacheElements();
    bindEvents();

    try {
      els.versionLabel.textContent = `v${chrome.runtime.getManifest().version}`;
    } catch {
      els.versionLabel.textContent = 'v1.0.0';
    }

    void updateShortcutLabel();
    await Promise.all([loadSettings(), inspectActivePage()]);
    render();

    if (ui.pageState && !ui.pageState.initialized) {
      window.setTimeout(refreshPageState, 280);
    }

    chrome.storage.onChanged.addListener(handleStorageChange);
  }

  function cacheElements() {
    els.siteName = document.getElementById('site-name');
    els.statusPill = document.getElementById('status-pill');
    els.statusText = document.getElementById('status-text');
    els.scopeHint = document.getElementById('scope-hint');
    els.modeInputs = [...document.querySelectorAll('.mode-input')];
    els.siteOnlySwitch = document.getElementById('site-only-switch');
    els.siteOnlyNote = document.getElementById('site-only-note');
    els.preserveSwitch = document.getElementById('preserve-switch');
    els.preserveNote = document.getElementById('preserve-note');
    els.smartRegionsSwitch = document.getElementById('smart-regions-switch');
    els.smartRegionsNote = document.getElementById('smart-regions-note');
    els.notice = document.getElementById('notice');
    els.noticeText = document.getElementById('notice-text');
    els.openOptions = document.getElementById('open-options');
    els.shortcutLabel = document.getElementById('shortcut-label');
    els.versionLabel = document.getElementById('version-label');
    els.toast = document.getElementById('toast');
  }

  function bindEvents() {
    els.openOptions.addEventListener('click', openOptionsPage);
    els.siteOnlySwitch.addEventListener('click', toggleSiteOnly);
    els.preserveSwitch.addEventListener('click', togglePreserveMedia);
    els.smartRegionsSwitch.addEventListener('click', toggleSmartRegions);

    for (const input of els.modeInputs) {
      input.addEventListener('change', () => {
        if (input.checked) {
          changeMode(input.value);
        }
      });
    }
  }

  async function loadSettings() {
    try {
      ui.settings = await shared.getSettings();
      ui.settingsError = null;
    } catch (error) {
      ui.settingsError = error instanceof Error ? error.message : String(error);
    }
  }

  async function inspectActivePage() {
    try {
      const tabs = await chrome.tabs.query({
        active: true,
        lastFocusedWindow: true
      });
      const tab = tabs[0];
      if (!tab) {
        ui.noticeText = '没有找到当前标签页，请重新打开扩展。';
        return;
      }

      ui.tab = tab;
      const url = tab.url || '';
      ui.origin = shared.siteKeyFromUrl(url);
      ui.displayTarget = shared.displayTargetFromUrl(url);

      if (url && shared.isRestrictedUrl(url)) {
        ui.noticeText = restrictedPageMessage(url);
        return;
      }

      const state = await getContentState(tab.id, url);
      if (!state?.supported) {
        ui.noticeText = url.startsWith('file:')
          ? '若这是本地文件，请在扩展详情中开启“允许访问文件网址”，然后刷新页面。'
          : '无法在当前页面应用主题。请刷新页面后重试，设置仍会用于其他网页。';
        return;
      }

      ui.supported = true;
      ui.pageState = state;
      ui.origin = state.origin || ui.origin;
      ui.displayTarget = shared.originLabel(ui.origin);
    } catch (error) {
      ui.noticeText = `读取当前页面失败：${error instanceof Error ? error.message : String(error)}`;
    }
  }

  function restrictedPageMessage(url) {
    if (url.startsWith('chrome://') || url.startsWith('edge://') ||
        url.startsWith('about:') || url.startsWith('chrome-extension://')) {
      return 'Chrome 不允许扩展修改内部页面。外观设置仍会应用到其他网站。';
    }
    if (url.includes('chromewebstore.google.com') || url.includes('chrome.google.com/webstore')) {
      return 'Chrome 应用商店不允许扩展修改页面。外观设置仍会应用到其他网站。';
    }
    return '此页面禁止扩展运行，外观设置仍会应用到其他网站。';
  }

  async function getContentState(tabId, url) {
    if (!tabId) {
      return null;
    }

    try {
      return await withTimeout(
        chrome.tabs.sendMessage(tabId, { type: 'LS_GET_STATE' }, { frameId: 0 }),
        1200
      );
    } catch {
      if (!canAttemptInjection(url)) {
        return null;
      }
    }

    if (!await injectThemeFiles(tabId)) {
      return null;
    }

    try {
      return await withTimeout(
        chrome.tabs.sendMessage(tabId, { type: 'LS_GET_STATE' }, { frameId: 0 }),
        1200
      );
    } catch {
      return null;
    }
  }

  function canAttemptInjection(url) {
    try {
      const parsed = new URL(url);
      return ['http:', 'https:', 'file:'].includes(parsed.protocol) &&
        !shared.isRestrictedUrl(url);
    } catch {
      return false;
    }
  }

  async function injectThemeFiles(tabId) {
    const files = ['shared.js', 'content.js'];
    const cssFiles = ['content.css'];
    try {
      await chrome.scripting.insertCSS({
        target: { tabId, allFrames: true },
        files: cssFiles
      });
      await chrome.scripting.executeScript({
        target: { tabId, allFrames: true },
        files
      });
      return true;
    } catch {
      try {
        await chrome.scripting.insertCSS({
          target: { tabId },
          files: cssFiles
        });
        await chrome.scripting.executeScript({
          target: { tabId },
          files
        });
        return true;
      } catch {
        return false;
      }
    }
  }

  async function refreshPageState() {
    if (!ui.supported || !ui.tab?.id) {
      return;
    }
    try {
      const state = await withTimeout(
        chrome.tabs.sendMessage(ui.tab.id, { type: 'LS_GET_STATE' }, { frameId: 0 }),
        1000
      );
      if (state?.supported) {
        ui.pageState = state;
        render();
      }
    } catch {
      return;
    }
  }

  function getSelectedMode() {
    if (!ui.settings) {
      return 'auto';
    }
    return shared.getSiteOverride(ui.settings, ui.origin) || ui.settings.globalMode;
  }

  function hasSiteOverride() {
    return Boolean(ui.origin && ui.settings && shared.getSiteOverride(ui.settings, ui.origin));
  }

  function render() {
    const targetLabel = ui.supported ? ui.displayTarget : ui.displayTarget || '当前页面';
    els.siteName.textContent = targetLabel;
    els.siteName.title = ui.pageState?.pageTitle || ui.tab?.title || targetLabel;

    renderStatus();
    renderModeOptions();
    renderScope();
    renderSiteOnlyRow();
    renderPreserveRow();
    renderSmartRegionsRow();
    renderNotice();
  }

  function renderStatus() {
    let tone = 'neutral';
    let text = '读取中';
    let title = '';

    if (ui.settingsError) {
      tone = 'warning';
      text = '设置异常';
      title = ui.settingsError;
    } else if (!ui.settings) {
      text = '读取中';
    } else if (!ui.supported) {
      tone = 'warning';
      text = '受限页面';
      title = ui.noticeText;
    } else {
      const selectedMode = getSelectedMode();
      const resolvedMode = shared.resolveMode(selectedMode);

      if (resolvedMode === 'off') {
        tone = 'off';
        text = '已暂停';
      } else if (resolvedMode === 'dark') {
        tone = 'dark';
        text = selectedMode === 'auto' ? '自动 · 暗色' : '暗色已开启';
      } else {
        tone = 'light';
        text = selectedMode === 'auto' ? '自动 · 亮色' : '亮色已开启';
      }

      if (ui.pageState?.naturalTheme) {
        const naturalLabel = ui.pageState.naturalTheme === 'dark' ? '深色' : '浅色';
        title = `网页原生${naturalLabel}${ui.pageState.inverted ? '，已智能反转颜色' : ''}`;
      }
    }

    els.statusPill.dataset.tone = tone;
    els.statusPill.title = title;
    els.statusText.textContent = text;
  }

  function renderModeOptions() {
    const selectedMode = getSelectedMode();
    const disabled = !ui.settings || Boolean(ui.settingsError) || ui.busy;
    for (const input of els.modeInputs) {
      input.checked = input.value === selectedMode;
      input.disabled = disabled;
    }
  }

  function renderScope() {
    if (!ui.settings) {
      els.scopeHint.textContent = '正在读取设置';
      return;
    }

    if (hasSiteOverride() && ui.supported) {
      els.scopeHint.textContent = `仅 ${shared.originLabel(ui.origin)}`;
      els.scopeHint.title = '当前选择只应用于这个网站';
    } else {
      els.scopeHint.textContent = '应用于所有网站';
      els.scopeHint.title = ui.supported
        ? '除非某个网站已开启独立设置，否则应用于所有网站'
        : '此页不可用，但设置仍会应用到其他网站';
    }
  }

  function renderSiteOnlyRow() {
    const enabled = hasSiteOverride() && ui.supported;
    const canToggle = Boolean(ui.settings && ui.supported && ui.origin) && !ui.busy;

    els.siteOnlySwitch.disabled = !canToggle;
    els.siteOnlySwitch.setAttribute('aria-checked', String(enabled));
    els.siteOnlySwitch.setAttribute(
      'aria-label',
      enabled ? '关闭当前网站的独立设置' : '为当前网站启用独立设置'
    );

    if (!ui.supported) {
      els.siteOnlyNote.textContent = '此页面不支持网站级设置';
    } else if (enabled) {
      els.siteOnlyNote.textContent = '已为当前网站单独设置';
    } else {
      els.siteOnlyNote.textContent = '为当前网站保存独立外观';
    }
  }

  function renderPreserveRow() {
    const preserve = ui.settings ? ui.settings.preserveMedia : true;
    els.preserveSwitch.disabled = !ui.settings || Boolean(ui.settingsError) || ui.busy;
    els.preserveSwitch.setAttribute('aria-checked', String(preserve));
    els.preserveNote.textContent = preserve
      ? '图片、视频和背景图不随网页反转'
      : '媒体元素和背景图也会跟随页面反转';
  }

  function renderSmartRegionsRow() {
    const enabled = ui.settings ? ui.settings.smartRegions : true;
    els.smartRegionsSwitch.disabled = !ui.settings || Boolean(ui.settingsError) || ui.busy;
    els.smartRegionsSwitch.setAttribute('aria-checked', String(enabled));
    els.smartRegionsNote.textContent = enabled
      ? '保留原有深色侧边栏和页头'
      : '所有区域统一反转';
  }

  function renderNotice() {
    let message = '';

    if (ui.settingsError) {
      message = '扩展设置读取失败，请关闭面板后重新打开。';
    } else if (!ui.supported) {
      message = ui.noticeText || '无法在当前页面应用主题。';
    }

    els.noticeText.textContent = message;
    els.notice.hidden = !message;
  }

  async function changeMode(mode) {
    if (!shared.isMode(mode) || !ui.settings || ui.busy) {
      return;
    }

    await performSave(() => {
      if (ui.supported && hasSiteOverride() && ui.origin) {
        return shared.setSiteMode(ui.origin, mode);
      }
      return shared.setGlobalMode(mode);
    }, '无法保存外观设置');
  }

  async function toggleSiteOnly() {
    if (!ui.settings || !ui.supported || !ui.origin || ui.busy) {
      if (!ui.supported) {
        showToast('此页面不支持网站级设置');
      }
      return;
    }

    const currentlyEnabled = hasSiteOverride();
    await performSave(() => {
      if (currentlyEnabled) {
        return shared.clearSiteMode(ui.origin);
      }
      return shared.setSiteMode(ui.origin, getSelectedMode());
    }, currentlyEnabled ? '无法清除网站设置' : '无法保存网站设置');
  }

  async function togglePreserveMedia() {
    if (!ui.settings || ui.busy) {
      return;
    }
    await performSave(
      () => shared.updateSettings({ preserveMedia: !ui.settings.preserveMedia }),
      '无法保存媒体设置'
    );
  }

  async function toggleSmartRegions() {
    if (!ui.settings || ui.busy) {
      return;
    }
    await performSave(
      () => shared.updateSettings({ smartRegions: !ui.settings.smartRegions }),
      '无法保存区域补偿设置'
    );
    await refreshPageState();
  }

  async function performSave(operation, fallbackMessage) {
    if (ui.busy) {
      return;
    }

    ui.busy = true;
    render();
    try {
      const nextSettings = await operation();
      if (nextSettings) {
        ui.settings = nextSettings;
      }
      ui.settingsError = null;
    } catch (error) {
      showToast(`${fallbackMessage}，请重试`);
      try {
        ui.settings = await shared.getSettings();
      } catch {
        ui.settingsError = error instanceof Error ? error.message : String(error);
      }
    } finally {
      ui.busy = false;
    }
    render();
  }

  async function handleStorageChange(changes, areaName) {
    if (areaName !== 'sync' ||
        !shared.SETTINGS_KEYS.some((key) => Object.prototype.hasOwnProperty.call(changes, key))) {
      return;
    }
    if (ui.busy) {
      return;
    }

    try {
      ui.settings = await shared.getSettings();
      ui.settingsError = null;
      render();
    } catch {
      return;
    }
  }

  async function openOptionsPage() {
    try {
      await chrome.runtime.openOptionsPage();
    } catch {
      showToast('无法打开设置页');
    }
  }

  async function updateShortcutLabel() {
    try {
      const commands = await chrome.commands.getAll();
      const command = commands.find((item) => item.name === 'toggle-site-theme');
      els.shortcutLabel.textContent = command?.shortcut || '未绑定快捷键';
    } catch {
      els.shortcutLabel.textContent = 'Alt + Shift + D';
    }
  }

  function showToast(message) {
    window.clearTimeout(ui.toastTimer);
    window.clearTimeout(ui.toastHideTimer);
    els.toast.textContent = message;
    els.toast.hidden = false;
    window.requestAnimationFrame(() => {
      els.toast.classList.add('is-visible');
    });

    ui.toastTimer = window.setTimeout(() => {
      els.toast.classList.remove('is-visible');
      ui.toastHideTimer = window.setTimeout(() => {
        els.toast.hidden = true;
      }, 180);
    }, 2600);
  }

  function withTimeout(promise, timeoutMs) {
    return new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => {
        reject(new Error('Timed out.'));
      }, timeoutMs);

      promise.then(
        (value) => {
          window.clearTimeout(timer);
          resolve(value);
        },
        (error) => {
          window.clearTimeout(timer);
          reject(error);
        }
      );
    });
  }
})();
