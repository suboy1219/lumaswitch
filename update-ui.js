(function () {
  'use strict';
  const button = document.getElementById('check-for-updates');
  const status = document.getElementById('update-status');
  const download = document.getElementById('update-download');
  button.addEventListener('click', async () => {
    if (button.disabled) return;
    button.disabled = true;
    status.textContent = '正在检查更新…';
    download.hidden = true;
    try {
      const current = chrome.runtime.getManifest().version;
      const result = await LumaUpdates.checkForUpdates(current);
      if (result?.isUpdateAvailable) {
        status.textContent = `发现新版本 ${result.tag}（当前 ${current}）。`;
        download.href = result.releaseUrl;
        download.hidden = false;
      } else {
        status.textContent = result ? `当前已是最新版本（${current}）。` : '暂时没有正式发布版。';
      }
    } catch {
      status.textContent = '检查失败：网络超时、GitHub 不可用或请求受限，请稍后重试。';
    } finally {
      button.disabled = false;
    }
  });
})();
