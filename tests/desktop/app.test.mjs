import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, afterEach, test } from 'node:test';
import { launch } from './app.mjs';

// The tests share one data folder and run in order, each in a fresh launch.
const dataDir = mkdtempSync(join(tmpdir(), 'annn-e2e-'));
let app;

afterEach(() => app?.quit());
after(() => rmSync(dataDir, { recursive: true, force: true }));

test('welcomes a new reader and applies their theme', async () => {
  app = await launch(dataDir);
  const { browser } = app;
  await browser.$('label*=Dark').click();
  await browser.$('html[data-theme="dark"]').waitForExist();
  await browser.$('button=Open my library').click();
  await browser.$('h2=No books yet').waitForDisplayed();
});

test('remembers both after a real restart', async () => {
  app = await launch(dataDir);
  const { browser } = app;
  await browser.$('h2=No books yet').waitForDisplayed();
  await browser.$('html[data-theme="dark"]').waitForExist();
});

test('blocks scripts the Content Security Policy does not allow', async () => {
  app = await launch(dataDir);
  const ran = await app.browser.execute(() => {
    const script = document.createElement('script');
    script.textContent = 'window.injected = true';
    document.head.append(script);
    return 'injected' in window;
  });
  assert.equal(ran, false);
});
