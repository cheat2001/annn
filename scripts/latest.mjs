// Gathers what a release needs into one folder: the installers, and latest.json, which tells
// copies of ANNN that there is a new version. Usage: node scripts/latest.mjs <from> <to>
import {
  copyFileSync,
  globSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = new URL('..', import.meta.url);

/** The installed copies that can update themselves, and the file each one takes. */
export const TARGETS = {
  'darwin-aarch64': '**/*.app.tar.gz',
  'windows-x86_64-nsis': '**/*-setup.exe',
  'linux-x86_64-appimage': '**/*.AppImage',
};
/** Downloads only. A reader updates these by hand. */
const INSTALLERS = ['**/*.dmg', '**/*.deb'];

/** What the changelog says about a version, as plain text. */
export function notes(changelog, version) {
  const [, section] = changelog.split(`\n## ${version}`);
  if (!section) throw new Error(`The changelog says nothing about ${version}`);
  return section
    .split('\n## ')[0]
    .slice(section.indexOf('\n'))
    .trim()
    .replace(/\n {2,}/g, ' ')
    .replace(/^- /gm, '• ')
    .replace(/\*\*|`/g, '');
}

function gather(from, to) {
  const { version } = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'));
  const url = `https://github.com/cheat2001/annn/releases/download/v${version}`;
  mkdirSync(to, { recursive: true });
  const only = (pattern) => {
    const found = globSync(pattern, { cwd: from }).filter((path) =>
      statSync(join(from, path)).isFile(),
    );
    if (found.length !== 1) throw new Error(`${pattern} matches ${found.length} files`);
    return join(from, found[0]);
  };

  const platforms = {};
  for (const [target, pattern] of Object.entries(TARGETS)) {
    const file = only(pattern);
    // The Mac one is named after neither its version nor its processor.
    const name = file.endsWith('.app.tar.gz')
      ? `ANNN_${version}_aarch64.app.tar.gz`
      : basename(file);
    if (!name.includes(`_${version}_`)) throw new Error(`${name} is not ${version}`);
    const signature = readFileSync(`${file}.sig`, 'utf8').trim();
    copyFileSync(file, join(to, name));
    platforms[target] = { url: `${url}/${name}`, signature };
  }
  for (const pattern of INSTALLERS) {
    const file = only(pattern);
    copyFileSync(file, join(to, basename(file)));
  }
  const latest = {
    version,
    notes: notes(readFileSync(new URL('CHANGELOG.md', root), 'utf8'), version),
    pub_date: new Date().toISOString(),
    platforms,
  };
  writeFileSync(join(to, 'latest.json'), `${JSON.stringify(latest, null, 2)}\n`);
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  gather(process.argv[2], process.argv[3]);
