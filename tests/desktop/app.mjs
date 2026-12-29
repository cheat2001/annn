import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { remote } from 'webdriverio';

// Test files run side by side, each in its own process with its own app.
const PORT = 20_000 + (process.pid % 20_000);
const DEFAULT_BINARY = fileURLToPath(
  new URL(
    `../../src-tauri/target/debug/annn${process.platform === 'win32' ? '.exe' : ''}`,
    import.meta.url,
  ),
);

async function untilReady(child) {
  for (let attempt = 0; attempt < 150; attempt++) {
    if (child.exitCode !== null) throw new Error(`ANNN exited with ${child.exitCode}`);
    const ready = await fetch(`http://127.0.0.1:${PORT}/status`).then(
      (response) => response.ok,
      () => false,
    );
    if (ready) return;
    await sleep(200);
  }
  throw new Error('ANNN did not start within 30 seconds');
}

/**
 * The window starts on about:blank, which has no Content Security Policy, and a
 * script sent while ANNN replaces that page is lost. Retry until ANNN is on screen.
 */
async function untilRendered(browser) {
  await browser.setTimeout({ script: 2000 });
  await browser.waitUntil(
    () =>
      browser
        .execute(() => document.querySelector('#root main') !== null)
        .catch(() => false),
    { timeout: 30_000, interval: 100, timeoutMsg: 'ANNN never appeared in its window' },
  );
}

async function quit(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = new Promise((resolve) => child.once('exit', resolve));
  child.kill();
  await exited;
}

/** The server answers a moment before the window exists, and refuses until then. */
async function connect() {
  for (let attempt = 0; ; attempt++) {
    try {
      return await remote({
        hostname: '127.0.0.1',
        port: PORT,
        logLevel: 'error',
        capabilities: {},
      });
    } catch (error) {
      if (attempt === 20 || !/No window could be found/.test(String(error))) throw error;
      await sleep(500);
    }
  }
}

/** Connects to the app that took the place of one this file started. */
export async function reconnect() {
  await sleep(1000);
  await untilReady({ exitCode: null });
  const browser = await connect();
  await untilRendered(browser);
  return browser;
}

/** Starts the real app and connects to the WebDriver server its `e2e` build embeds. */
export async function launch(dataDir, { binary = DEFAULT_BINARY, env = {} } = {}) {
  const child = spawn(binary, {
    stdio: ['ignore', 'inherit', 'inherit'],
    env: {
      ...process.env,
      ...env,
      ANNN_DATA_DIR: dataDir,
      TAURI_WEBDRIVER_PORT: String(PORT),
    },
  });
  try {
    await untilReady(child);
    const browser = await connect();
    await untilRendered(browser);
    return { browser, quit: () => quit(child) };
  } catch (error) {
    await quit(child);
    throw error;
  }
}
