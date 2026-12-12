import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const manifest = JSON.parse(fs.readFileSync(new URL('../public/manifest.json', import.meta.url), 'utf8'));
const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

// The popup injects with chrome.scripting.executeScript({ world: 'MAIN' | 'ISOLATED' }): ExecutionWorld is Chrome 95+.
test('minimum Chrome version covers executeScript world', () => {
  assert.ok(Number(manifest.minimum_chrome_version) >= 95, `minimum_chrome_version is ${manifest.minimum_chrome_version}`);
});

test('manifest and package.json versions match', () => {
  assert.equal(manifest.version, pkg.version);
});
