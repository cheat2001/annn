import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { TARGETS } from '../../scripts/latest.mjs';

const TAURI = createRequire(import.meta.url).resolve('@tauri-apps/cli/tauri.js');
const tauri = (...args) =>
  execFileSync(process.execPath, [TAURI, 'signer', ...args], { stdio: 'pipe' });

/** A key made for one test, so that none needs the real one. */
export function makeKey(path) {
  tauri('generate', '--ci', '--write-keys', path);
  return { path, public: readFileSync(`${path}.pub`, 'utf8').trim() };
}

/** Signs a file for a version, and returns the signature. */
export function sign(key, file, version) {
  const version_ = version ? ['--app-version', version] : [];
  tauri('sign', '--private-key-path', key.path, '--password', '', ...version_, file);
  return readFileSync(`${file}.sig`, 'utf8').trim();
}

/** Stands in for GitHub: a list with the newest version, and its file. */
export class Releases {
  asked = 0;
  #release = null;
  #server = createServer((request, response) => {
    if (request.url === '/latest.json') {
      this.asked++;
      if (!this.#release) return response.writeHead(404).end();
      const { version, notes, signature, only } = this.#release;
      const entry = { url: `${this.origin}/file`, signature };
      // The copies tests run came from no installer, so they look for the plain name.
      const targets = [...Object.keys(TARGETS), 'windows-x86_64', 'linux-x86_64'];
      const platforms = Object.fromEntries(
        (only ?? targets).map((target) => [target, entry]),
      );
      return response.end(JSON.stringify({ version, notes, platforms }));
    }
    const { file } = this.#release;
    response.writeHead(200, { 'content-length': file.length }).end(file);
  });

  async open() {
    await new Promise((done) => this.#server.listen(0, '127.0.0.1', done));
    this.origin = `http://127.0.0.1:${this.#server.address().port}`;
    return this;
  }

  publish = (release) => (this.#release = release);
  close = () => this.#server.close();
  /** What makes the app ask here, and trust only this key. */
  env = (key) => ({
    ANNN_E2E_UPDATE_URL: `${this.origin}/latest.json`,
    ANNN_E2E_UPDATE_KEY: key.public,
  });
}

/** Signs some contents as a version. `sent` is what arrives, if not the same. */
export function release(
  key,
  path,
  version,
  { signedAs = version, sent, notes = '' } = {},
) {
  writeFileSync(path, `ANNN ${version}`);
  const signature = sign(key, path, signedAs);
  return { version, notes, signature, file: Buffer.from(sent ?? readFileSync(path)) };
}
