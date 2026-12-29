// Gathers the licenses of everything inside the app into public/licenses.txt, which
// Settings shows. Most of them ask to be passed on with every copy.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const run = (program, args) =>
  JSON.parse(
    execFileSync(program, args, {
      cwd: root,
      maxBuffer: 1 << 28,
      stdio: ['ignore', 'pipe', 'inherit'],
      // pnpm is a script on Windows, which only a shell can start. No argument is a variable.
      shell: process.platform === 'win32',
    }),
  );

const IS_LICENSE = /^(licen[cs]e|copying|notice|copyright|unlicense|ofl)/i;
const textsIn = (folder) =>
  readdirSync(folder)
    .filter((name) => IS_LICENSE.test(name) && statSync(join(folder, name)).isFile())
    .sort()
    .map((name) =>
      readFileSync(join(folder, name), 'utf8').replaceAll('\r\n', '\n').trim(),
    );

/** Every part of the app as { name, license, texts }. */
const parts = [];

// Used while building or testing, or types only: no part of these is in the app.
const NOT_SHIPPED = /^(@types\/|@napi-rs\/|csstype$)/;
for (const [license, packages] of Object.entries(
  run('pnpm', ['licenses', 'list', '--prod', '--json']),
)) {
  for (const { name, versions, paths } of packages) {
    if (NOT_SHIPPED.test(name)) continue;
    parts.push({
      name: `${name} ${versions.join(', ')}`,
      license,
      texts: textsIn(paths[0]),
    });
  }
}

const { packages, resolve, workspace_members } = run('cargo', [
  'metadata',
  '--format-version=1',
  '--locked',
  '--manifest-path=src-tauri/Cargo.toml',
]);
const byId = new Map(packages.map((found) => [found.id, found]));
const nodes = new Map(resolve.nodes.map((node) => [node.id, node]));
const seen = new Set(workspace_members);
const queue = [...workspace_members];
while (queue.length > 0) {
  for (const { pkg, dep_kinds } of nodes.get(queue.pop()).deps) {
    // Only what is compiled into the app, not what builds or tests it.
    if (seen.has(pkg) || dep_kinds.every(({ kind }) => kind !== null)) continue;
    seen.add(pkg);
    queue.push(pkg);
    const { name, version, license, manifest_path } = byId.get(pkg);
    parts.push({
      name: `${name} ${version}`,
      license,
      texts: textsIn(dirname(manifest_path)),
    });
  }
}

const file = (path) => readFileSync(join(root, path), 'utf8').trim();
parts.push(
  { name: 'foliate-js', license: 'MIT', texts: [file('src/vendor/foliate-js/LICENSE')] },
  {
    name: 'CMU Pronouncing Dictionary',
    license: 'BSD-2-Clause',
    texts: [file('data/cmudict-LICENSE.txt')],
  },
  {
    name: 'Open English WordNet 2026, https://en-word.net',
    license: 'CC BY 4.0, https://creativecommons.org/licenses/by/4.0/',
    texts: [],
  },
  {
    name: 'Khmer entries from Wiktionary, https://en.wiktionary.org, condensed',
    license: 'CC BY-SA 4.0, https://creativecommons.org/licenses/by-sa/4.0/',
    texts: [],
  },
);
for (const folder of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
  const texts = textsIn(join(root, 'public/pdfjs', folder));
  if (texts.length > 0)
    parts.push({ name: `PDF.js ${folder}`, license: 'See below', texts });
}

// Many parts share the same words, so each text is written once.
const sharing = new Map();
for (const { name, texts } of parts)
  for (const text of new Set(texts))
    sharing.set(text, [...(sharing.get(text) ?? []), name]);

parts.sort((a, b) => a.name.localeCompare(b.name, 'en'));
const out = [
  'ANNN is made with the work of many people. These are the parts inside it.',
  '',
  ...parts.map(({ name, license }) => `${name}: ${license ?? 'see its license'}`),
];
for (const [text, names] of sharing)
  out.push('', '-'.repeat(72), names.join('\n'), '', text);
mkdirSync(join(root, 'public'), { recursive: true });
writeFileSync(join(root, 'public/licenses.txt'), `${out.join('\n')}\n`);
const without = parts.filter(({ texts, license }) => texts.length === 0 && !license);
if (without.length > 0) throw new Error(`No license: ${without.map(({ name }) => name)}`);
console.log(`${parts.length} parts, ${sharing.size} license texts`);
