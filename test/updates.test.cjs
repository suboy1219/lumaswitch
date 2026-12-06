const assert = require('node:assert/strict');
const { test } = require('node:test');
const { PROJECT_URL, releaseResult, checkForUpdates } = require('../updates.js');

test('compares numeric stable versions and constructs this project release URL', () => {
  assert.equal(releaseResult({ tag_name: 'v1.0.10' }, '1.0.6').isUpdateAvailable, true);
  assert.equal(releaseResult({ tag_name: 'v1.0.6' }, '1.0.6').isUpdateAvailable, false);
  assert.equal(releaseResult({ tag_name: 'v1.0.5' }, '1.0.6').isUpdateAvailable, false);
  assert.equal(releaseResult({ tag_name: 'v1.0.7', html_url: 'https://example.com' }, '1.0.6').releaseUrl,
    `${PROJECT_URL}/releases/tag/v1.0.7`);
  assert.equal(releaseResult({ tag_name: 'v1.1.0-beta', prerelease: true }, '1.0.6'), null);
  assert.equal(releaseResult({ draft: true }, '1.0.6'), null);
  for (const value of [null, [], {}, { tag_name: 'v1.1.0-beta' }]) {
    assert.throws(() => releaseResult(value, '1.0.6'));
  }
});

test('handles no release, request failures, malformed JSON and response limits', async () => {
  const response = (status, body) => async () => ({ status, ok: status === 200, text: async () => body });
  assert.equal(await checkForUpdates('1.0.6', response(404, '')), null);
  for (const code of [403, 429, 500]) await assert.rejects(checkForUpdates('1.0.6', response(code, '')));
  await assert.rejects(checkForUpdates('1.0.6', response(200, 'invalid')));
  await assert.rejects(checkForUpdates('1.0.6', response(200, ' '.repeat(1024 * 1024 + 1))));
  await assert.rejects(checkForUpdates('1.0.6', async () => { throw new Error('offline'); }));
});

test('aborts a stalled request and sends no credentials', async () => {
  await assert.rejects(checkForUpdates('1.0.6', async (url, options) => {
    assert.equal(options.credentials, 'omit');
    return new Promise((resolve, reject) => options.signal.addEventListener('abort',
      () => reject(new Error('aborted')), { once: true }));
  }, 10), /aborted/);
});
