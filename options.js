(() => {
  'use strict';

  const shared = globalThis.LumaSwitch;
  if (!shared) {
    return;
  }

  const els = {};
  const state = {
    settings: null,
    settingsError: null,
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

    await loadSettings();
    render();
    void loadShortcut();

    chrome.storage.onChanged.addListener(handleStorageChange);
  }

  function cacheElements() {
    els.modeInputs = [...document.querySelectorAll('.mode-input')];
    els.preserveSwitch = document.getElementById('preserve-switch');
    els.smartRegionsSwitch = document.getElementById('smart-regions-switch');
    els.shortcutValue = document.getElementById('shortcut-value');
    els.siteCount = document.getElementById('site-count');
    els.clearSites = document.getElementById('clear-sites');
    els.siteList = document.getElementById('site-list');
    els.emptySites = document.getElementById('empty-sites');
    els.resetSettings = document.getElementById('reset-settings');
    els.settingsError = document.getElementById('settings-error');
    els.settingsErrorText = document.getElementById('settings-error-text');
    els.confirmDialog = document.getElementById('confirm-dialog');
    els.confirmTitle = document.getElementById('confirm-title');
    els.confirmMessage = document.getElementById('confirm-message');
    els.confirmAction = document.getElementById('confirm-action');
    els.toast = document.getElementById('toast');
    els.versionLabel = document.getElementById('version-label');
  }

  function bindEvents() {
    for (const input of els.modeInputs) {
      input.addEventListener('change', () => {
        if (input.checked) {
          changeGlobalMode(input.value);
        }
      });
    }

    els.preserveSwitch.addEventListener('click', togglePreserveMedia);
    els.smartRegionsSwitch.addEventListener('click', toggleSmartRegions);
    els.clearSites.addEventListener('click', clearAllSiteModes);
    els.resetSettings.addEventListener('click', resetAllSettings);

    els.siteList.addEventListener('change', (event) => {
      const select = event.target.closest('select.site-mode-select');
      if (select) {
        updateSiteMode(select.dataset.origin, select.value);
      }
    });

    els.siteList.addEventListener('click', (event) => {
      const removeButton = event.target.closest('button.remove-site');
      if (removeButton) {
        removeSiteMode(removeButton.dataset.removeOrigin);
      }
    });

    els.confirmDialog.addEventListener('click', (event) => {
      if (event.target === els.confirmDialog) {
        els.confirmDialog.close('cancel');
      }
    });
  }

  async function loadSettings() {
    try {
      state.settings = await shared.getSettings();
      state.settingsError = null;
    } catch (error) {
      state.settingsError = error instanceof Error ? error.message : String(error);
      state.settings = null;
    }
  }

  function render() {
    renderError();
    renderModes();
    renderPreserveOption();
    renderSmartRegionsOption();
    renderSiteList();
  }

  function renderError() {
    const hasError = Boolean(state.settingsError);
    els.settingsError.hidden = !hasError;
    if (hasError) {
      els.settingsErrorText.textContent = `无法读取扩展设置：${state.settingsError}`;
    }
  }

  function renderModes() {
    const selectedMode = state.settings?.globalMode || 'auto';
    const disabled = !state.settings || Boolean(state.settingsError) || state.busy;
    for (const input of els.modeInputs) {
      input.checked = input.value === selectedMode;
      input.disabled = disabled;
    }
    els.resetSettings.disabled = !state.settings || Boolean(state.settingsError) || state.busy;
  }

  function renderPreserveOption() {
    const preserve = state.settings ? state.settings.preserveMedia : true;
    els.preserveSwitch.setAttribute('aria-checked', String(preserve));
    els.preserveSwitch.disabled = !state.settings || Boolean(state.settingsError) || state.busy;
  }

  function renderSmartRegionsOption() {
    const enabled = state.settings ? state.settings.smartRegions : true;
    els.smartRegionsSwitch.setAttribute('aria-checked', String(enabled));
    els.smartRegionsSwitch.disabled = !state.settings || Boolean(state.settingsError) || state.busy;
  }

  function renderSiteList() {
    const siteModes = state.settings?.siteModes || {};
    const entries = Object.entries(siteModes)
      .filter(([, mode]) => shared.isMode(mode))
      .sort(([originA], [originB]) => {
        return shared.originLabel(originA).localeCompare(shared.originLabel(originB), 'zh-CN');
      });

    els.siteCount.textContent = `${entries.length} 个网站`;
    els.clearSites.disabled = entries.length === 0 || state.busy;
    els.emptySites.hidden = entries.length > 0;
    els.siteList.replaceChildren();

    for (const [origin, mode] of entries) {
      els.siteList.appendChild(createSiteRow(origin, mode));
    }
  }

  function createSiteRow(origin, mode) {
    const label = shared.originLabel(origin);
    const row = document.createElement('div');
    row.className = 'site-row';
    row.style.setProperty('--site-accent', `var(--mode-${mode})`);
    row.style.setProperty('--site-soft', `var(--mode-${mode}-soft)`);

    const avatar = document.createElement('div');
    avatar.className = 'site-avatar';
    avatar.setAttribute('aria-hidden', 'true');
    avatar.textContent = avatarLetter(label);

    const info = document.createElement('div');
    info.className = 'site-info';

    const host = document.createElement('div');
    host.className = 'site-host';
    host.textContent = label;
    host.title = origin;

    const meta = document.createElement('div');
    meta.className = 'site-meta';
    meta.textContent = `独立设置 · ${shared.MODE_LABELS[mode] || mode}`;

    info.append(host, meta);

    const selectWrap = document.createElement('div');
    selectWrap.className = 'select-wrap';

    const select = document.createElement('select');
    select.className = 'site-mode-select';
    select.dataset.origin = origin;
    select.setAttribute('aria-label', `${label} 的外观`);
    select.disabled = state.busy;

    for (const optionMode of shared.MODES) {
      const option = document.createElement('option');
      option.value = optionMode;
      option.textContent = shared.MODE_LABELS[optionMode];
      option.selected = optionMode === mode;
      select.appendChild(option);
    }

    selectWrap.appendChild(select);

    const remove = document.createElement('button');
    remove.className = 'remove-site';
    remove.type = 'button';
    remove.dataset.removeOrigin = origin;
    remove.textContent = '×';
    remove.title = `移除 ${label} 的独立设置`;
    remove.setAttribute('aria-label', `移除 ${label} 的独立设置`);
    remove.disabled = state.busy;

    row.append(avatar, info, selectWrap, remove);
    return row;
  }

  function avatarLetter(label) {
    const normalized = String(label).replace(/^www\./i, '');
    const match = normalized.match(/[a-zA-Z0-9\u3400-\u9fff]/);
    return (match?.[0] || '•').toUpperCase();
  }

  async function changeGlobalMode(mode) {
    if (!shared.isMode(mode)) {
      return;
    }
    await persist(
      () => shared.setGlobalMode(mode),
      '无法保存默认外观'
    );
  }

  async function togglePreserveMedia() {
    if (!state.settings) {
      return;
    }
    await persist(
      () => shared.updateSettings({ preserveMedia: !state.settings.preserveMedia }),
      '无法保存媒体设置'
    );
  }

  async function toggleSmartRegions() {
    if (!state.settings) {
      return;
    }
    await persist(
      () => shared.updateSettings({ smartRegions: !state.settings.smartRegions }),
      '无法保存区域补偿设置'
    );
  }

  async function updateSiteMode(origin, mode) {
    if (!origin || !shared.isMode(mode)) {
      return;
    }
    await persist(
      () => shared.setSiteMode(origin, mode),
      '无法更新网站设置'
    );
  }

  async function removeSiteMode(origin) {
    if (!origin) {
      return;
    }
    await persist(
      () => shared.clearSiteMode(origin),
      '无法移除网站设置'
    );
  }

  async function clearAllSiteModes() {
    if (!state.settings || Object.keys(state.settings.siteModes).length === 0) {
      return;
    }

    const count = Object.keys(state.settings.siteModes).length;
    const confirmed = await askConfirmation({
      title: '清除所有网站例外？',
      message: `将移除 ${count} 个网站的独立外观。默认外观和媒体选项会保持不变。`,
      actionLabel: '清除全部'
    });
    if (!confirmed) {
      return;
    }

    await persist(
      () => shared.clearAllSiteModes(),
      '无法清除网站设置'
    );
  }

  async function resetAllSettings() {
    const confirmed = await askConfirmation({
      title: '恢复默认设置？',
      message: '默认外观将恢复为自动，所有网站例外会被清除，并重新开启媒体原色和智能区域补偿。此操作无法撤销。',
      actionLabel: '恢复默认'
    });
    if (!confirmed) {
      return;
    }

    await persist(
      () => shared.resetSettings(),
      '无法恢复默认设置'
    );
  }

  function askConfirmation({ title, message, actionLabel }) {
    els.confirmTitle.textContent = title;
    els.confirmMessage.textContent = message;
    els.confirmAction.textContent = actionLabel;
    els.confirmDialog.returnValue = '';
    els.confirmDialog.showModal();

    return new Promise((resolve) => {
      els.confirmDialog.addEventListener('close', () => {
        resolve(els.confirmDialog.returnValue === 'confirm');
      }, { once: true });
    });
  }

  async function persist(operation, fallbackMessage) {
    if (state.busy) {
      return;
    }

    state.busy = true;
    render();

    let success = false;
    try {
      const nextSettings = await operation();
      if (nextSettings) {
        state.settings = nextSettings;
      }
      state.settingsError = null;
      success = true;
    } catch {
      showToast(`${fallbackMessage}，请重试`);
      try {
        state.settings = await shared.getSettings();
        state.settingsError = null;
      } catch (error) {
        state.settingsError = error instanceof Error ? error.message : String(error);
      }
    } finally {
      state.busy = false;
      render();
    }

    return success;
  }

  async function handleStorageChange(changes, areaName) {
    if (areaName !== 'sync' ||
        !shared.SETTINGS_KEYS.some((key) => Object.prototype.hasOwnProperty.call(changes, key)) ||
        state.busy) {
      return;
    }

    await loadSettings();
    render();
  }

  async function loadShortcut() {
    try {
      const commands = await chrome.commands.getAll();
      const command = commands.find((item) => item.name === 'toggle-site-theme');
      els.shortcutValue.textContent = command?.shortcut || '未绑定';
    } catch {
      els.shortcutValue.textContent = 'Alt + Shift + D';
    }
  }

  function showToast(message) {
    window.clearTimeout(state.toastTimer);
    window.clearTimeout(state.toastHideTimer);
    els.toast.textContent = message;
    els.toast.hidden = false;
    window.requestAnimationFrame(() => {
      els.toast.classList.add('is-visible');
    });

    state.toastTimer = window.setTimeout(() => {
      els.toast.classList.remove('is-visible');
      state.toastHideTimer = window.setTimeout(() => {
        els.toast.hidden = true;
      }, 180);
    }, 2800);
  }
})();
