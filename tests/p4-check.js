const assert = require('assert');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const app = read('app.js');
assert.ok(app.includes('scheduleCloudSave'));
assert.ok(app.includes('resetAccountData'));
assert.ok(app.includes('accountEmail'));
assert.ok(app.includes('lastLoginAt'));
assert.ok(app.includes('jhp-guest-state'));
assert.ok(read('index.html').includes('btn-login-guest'));
assert.ok(read('onboarding.js').includes('jhp-guest-notice-seen'));
assert.ok(!read('index.html').includes('btn-skip-login'));
assert.ok(read('onboarding.js').includes('signInWithRedirect'));
assert.ok(!read('settings.html').includes('JSON 파일'));
assert.ok(!read('routine.html').includes('JSON 내보내기'));
for (const page of ['index.html','home.html','routine.html','analysis.html','settings.html']) {
  const html = read(page);
  assert.ok(html.includes('apple-touch-icon'), page);
  assert.ok(html.includes('apple-mobile-web-app-capable'), page);
}
const manifest = JSON.parse(read('manifest.webmanifest'));
assert.equal(manifest.display, 'standalone');
assert.equal(manifest.icons[0].sizes, '512x512');
assert.ok(read('icon.svg').includes('data:image/png;base64,'));
assert.ok(read('service-worker.js').includes("CACHE_NAME = 'jhp-v68'"));
console.log('P4 checks passed');

const swVersion = read('service-worker.js').match(/jhp-v(\d+)/)[1];
assert.ok(read('settings.js').includes(`const APP_VERSION = ${swVersion};`), 'settings APP_VERSION must match service worker cache version');
