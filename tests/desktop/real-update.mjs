// Installs ANNN, and lets it update itself to a newer version, as a reader's copy would.
// Takes two builds with an installer each, so it is not one of the usual tests. The copy has
// the tests' own name and folder, so it never meets a real one.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  cpSync,
  globSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { TARGETS } from '../../scripts/latest.mjs';
import { launch, reconnect } from './app.mjs';
import { Releases, makeKey, sign } from './updates.mjs';

const NEW = '99.0.0';
const root = fileURLToPath(new URL('../..', import.meta.url));
const bundles = join(root, 'src-tauri/target/debug/bundle');
// Tauri does not start from a folder that is a link, as the temporary one on a Mac is.
const work = mkdtempSync(join(realpathSync(tmpdir()), 'annn-update-'));
const cli = createRequire(import.meta.url).resolve('@tauri-apps/cli/tauri.js');
const key = makeKey(join(work, 'test.key'));

const system = {
  darwin: {
    bundle: 'app',
    made: 'macos/ANNN.app',
    update: 'macos/ANNN.app.tar.gz',
    install(from) {
      const app = join(work, 'ANNN.app');
      cpSync(from, app, { recursive: true, verbatimSymlinks: true });
      return join(app, 'Contents/MacOS/annn');
    },
  },
  linux: {
    bundle: 'appimage',
    made: 'appimage/*.AppImage',
    update: 'appimage/*.AppImage',
    install(from) {
      const app = join(work, 'ANNN.AppImage');
      copyFileSync(from, app);
      chmodSync(app, 0o755);
      return app;
    },
  },
  win32: {
    bundle: 'nsis',
    made: 'nsis/*-setup.exe',
    update: 'nsis/*-setup.exe',
    install(from) {
      const folder = join(work, 'ANNN');
      execFileSync(from, ['/S', `/D=${folder}`]);
      return join(folder, 'annn.exe');
    },
  },
}[process.platform];

/** Builds one version, and returns a copy of what `pattern` names. */
function build(version, pattern, name) {
  rmSync(bundles, { recursive: true, force: true });
  const config = JSON.stringify({
    version,
    bundle: { createUpdaterArtifacts: true },
    plugins: { updater: { pubkey: key.public } },
  });
  execFileSync(
    process.execPath,
    [cli, 'build', '--debug', '--features', 'e2e', '--bundles', system.bundle].concat([
      '--config',
      'src-tauri/tauri.e2e.conf.json',
      '--config',
      config,
    ]),
    {
      cwd: root,
      stdio: 'inherit',
      env: {
        ...process.env,
        TAURI_SIGNING_PRIVATE_KEY: readFileSync(key.path, 'utf8').trim(),
        TAURI_SIGNING_PRIVATE_KEY_PASSWORD: '',
      },
    },
  );
  const [found] = globSync(pattern, { cwd: bundles });
  assert.ok(found, `no ${pattern} was made`);
  const copy = join(work, name);
  cpSync(join(bundles, found), copy, { recursive: true, verbatimSymlinks: true });
  return copy;
}

/** The new version is not a child of this process. */
const stop = (binary) =>
  process.platform === 'win32'
    ? spawnSync('taskkill', ['/F', '/IM', 'annn.exe'])
    : spawnSync('pkill', ['-f', process.platform === 'linux' ? 'annn' : binary]);

async function later() {
  await sleep(6000);
  return reconnect();
}

const powershell = (command) =>
  spawnSync('powershell', ['-NoProfile', '-Command', command], {
    encoding: 'utf8',
  }).stdout.trim();

/**
 * On Windows the installer opens the new version as the signed-in user would, without this
 * test's settings, so nothing can be asked of that copy. Its file and process still show what
 * happened, and opening it again shows what it kept.
 */
async function afterInstaller() {
  const installed = () =>
    powershell(`(Get-Item '${binary}' -ErrorAction Ignore).VersionInfo.ProductVersion`);
  for (let i = 0; i < 45 && !installed().startsWith(NEW); i++) await sleep(2000);
  assert.match(installed(), new RegExp(`^${NEW}`), 'the installer changed nothing');
  let opened = '';
  for (let i = 0; i < 15 && !opened; i++) {
    await sleep(2000);
    opened = powershell('(Get-Process annn -ErrorAction Ignore).Path');
  }
  console.log(
    opened ? `It opened again by itself: ${opened}` : 'It did not open by itself.',
  );
  stop(binary);
  await sleep(1500);
  const again = await launch(join(work, 'data'), { binary, env: releases.env(key) });
  return again.browser;
}

const releases = await new Releases().open();
let binary;
let failed = true;
try {
  const update = build(
    NEW,
    system.update,
    `update${system.update.replace(/.*\*?ANNN|.*\*/, '')}`,
  );
  const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const old = build(version, system.made, `old${system.made.replace(/.*(ANNN|\*)/, '')}`);
  binary = system.install(old);
  releases.publish({
    version: NEW,
    notes: 'A real update',
    signature: sign(key, update, NEW),
    file: readFileSync(update),
    // Only the names a real release has.
    only: Object.keys(TARGETS),
  });

  const { browser } = await launch(join(work, 'data'), {
    binary,
    env: releases.env(key),
  });
  await browser.$('label*=Dark').click();
  await browser.$('button=Open my library').click();
  await browser.$('button=Settings').click();
  await browser.$(`p*=Version ${version}`).waitForExist({ timeout: 10_000 });
  await browser.$('button=Check for updates').click();
  await browser.$('button=See what’s new').waitForExist({ timeout: 10_000 });
  await browser.pause(500);
  await browser.$('button=See what’s new').click();
  await browser.$('button=Update now').click();
  // The old one leaves, and the new one opens in its place by itself.
  const updated = await (process.platform === 'win32' ? afterInstaller() : later());
  await updated.$('html[data-theme="dark"]').waitForExist({ timeout: 10_000 });
  await updated.$('button=Settings').click();
  await updated.$(`p*=Version ${NEW}`).waitForExist({ timeout: 10_000 });
  await updated.$('button=Check for updates').click();
  await updated.$('p=You have the newest version.').waitForExist({ timeout: 10_000 });
  if (process.platform === 'darwin')
    execFileSync('codesign', ['--verify', '--deep', join(work, 'ANNN.app')]);
  failed = false;
  console.log(`ANNN ${version} updated itself to ${NEW}, and kept its settings.`);
} finally {
  if (binary) stop(binary);
  releases.close();
  try {
    rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
  } catch (error) {
    // Must not hide what went wrong before.
    console.warn(`The test's folder is still in use: ${error.message}`);
  }
}
process.exit(failed ? 1 : 0);
