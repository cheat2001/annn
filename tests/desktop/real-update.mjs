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
import { launch } from './app.mjs';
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

const powershell = (command) =>
  spawnSync('powershell', ['-NoProfile', '-Command', command], {
    encoding: 'utf8',
  }).stdout.trim();

/** The version of the installed copy, as its files tell it. */
const installed = {
  darwin: () =>
    spawnSync('defaults', [
      'read',
      join(work, 'ANNN.app/Contents/Info.plist'),
      'CFBundleShortVersionString',
    ]).stdout.toString(),
  // An AppImage is one file, which the update replaces with itself.
  linux: (update) => (readFileSync(binary).equals(readFileSync(update)) ? NEW : 'old'),
  win32: () =>
    powershell(`(Get-Item '${binary}' -ErrorAction Ignore).VersionInfo.ProductVersion`),
}[process.platform];

/** The process numbers of the running copies. A Mac may have a real ANNN open as well. */
const running = () =>
  (process.platform === 'win32'
    ? powershell('(Get-Process annn -ErrorAction Ignore).Id')
    : spawnSync(
        'pgrep',
        process.platform === 'darwin' ? ['-f', binary] : ['-x', 'annn'],
      ).stdout.toString()
  )
    .split(/\s+/)
    .filter(Boolean);

async function until(check, seconds, message) {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(500))
    if (await check()) return;
  throw new Error(message);
}

/**
 * The new version starts while the old one still holds the port of its WebDriver server, and
 * on Windows without this test's settings, so nothing may be asked of that copy. Its files and
 * process show what happened, and opening it again shows what it kept.
 */
async function afterUpdate(old, update) {
  // A debug build takes its time to check the signature of a large file.
  await until(
    () => installed(update).startsWith(NEW),
    60,
    'the installed copy did not change',
  );
  await until(
    () => {
      const now = running();
      return now.length > 0 && !now.some((id) => old.includes(id));
    },
    30,
    'the new version did not take the place of the old one by itself',
  );
  // Long enough to see that it stays open.
  await sleep(2000);
  assert.ok(running().length > 0, 'the new version closed again');
  stop(binary);
  await until(() => running().length === 0, 15, 'the new version did not close');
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
  const before = running();
  await browser.$('button=Update now').click();
  // The old one leaves, and the new one opens in its place by itself.
  const updated = await afterUpdate(before, update);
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
