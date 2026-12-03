importScripts('shared.js');

const shared = self.LumaSwitch;

chrome.runtime.onInstalled.addListener(() => {
  initializeSettings().catch((error) => {
    console.warn('LumaSwitch could not initialize settings.', error);
  });
});

chrome.commands.onCommand.addListener((command) => {
  if (command !== 'toggle-site-theme') {
    return;
  }
  toggleActiveTab().catch((error) => {
    console.warn('LumaSwitch could not toggle the active tab.', error);
  });
});

async function initializeSettings() {
  const raw = await chrome.storage.sync.get(null);
  const patch = {};

  if (!shared.isMode(raw.globalMode)) {
    patch.globalMode = shared.DEFAULT_SETTINGS.globalMode;
  }
  if (!raw.siteModes || typeof raw.siteModes !== 'object' || Array.isArray(raw.siteModes)) {
    patch.siteModes = {};
  }
  if (typeof raw.preserveMedia !== 'boolean') {
    patch.preserveMedia = shared.DEFAULT_SETTINGS.preserveMedia;
  }
  if (typeof raw.smartRegions !== 'boolean') {
    patch.smartRegions = shared.DEFAULT_SETTINGS.smartRegions;
  }

  if (Object.keys(patch).length > 0) {
    await chrome.storage.sync.set(patch);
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
    return;
  } catch {
    await chrome.scripting.insertCSS({
      target: { tabId },
      files: cssFiles
    });
    await chrome.scripting.executeScript({
      target: { tabId },
      files
    });
  }
}

async function toggleActiveTab() {
  const [tab] = await chrome.tabs.query({
    active: true,
    lastFocusedWindow: true
  });
  if (!tab?.id) {
    return;
  }

  const message = { type: 'LS_TOGGLE' };
  try {
    await chrome.tabs.sendMessage(tab.id, message, { frameId: 0 });
    return;
  } catch {
    await injectThemeFiles(tab.id);
  }

  await chrome.tabs.sendMessage(tab.id, message, { frameId: 0 });
}
