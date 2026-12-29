// Builds the offline dictionary that ships with ANNN. Downloads its two larger sources once,
// checks them against known hashes, and skips everything if the result is up to date.
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { inflateRawSync } from 'node:zlib';

const OUT = 'src-tauri/resources/dictionary.db';
const CACHE = 'node_modules/.cache/annn';
const SOURCES = {
  wordnet: {
    url: 'https://github.com/globalwordnet/english-wordnet/releases/download/2026-edition/english-wordnet-2026-json.zip',
    sha256: '126d271824ccfb57a991bbdfdf4d73b2662bda54b461a010b1aed83eb2a04597',
  },
  cmudict: {
    url: 'https://raw.githubusercontent.com/cmusphinx/cmudict/0f8072f814306c5ee4fbf992ed853601b12c01f9/cmudict.dict',
    sha256: '81917843c7f44ce2b094ac63873c2c7a4cf802040792c455ba3ca406891c3d22',
  },
};

const sha256 = (data) => createHash('sha256').update(data).digest('hex');

// The sources and this script decide the result, so together they name its version.
const version = sha256(
  Buffer.concat([
    readFileSync('scripts/dictionary.mjs'),
    readFileSync('data/khmer.json'),
  ]),
).slice(0, 16);
if (existsSync(OUT) && existsSync(`${OUT}.version`)) {
  if (readFileSync(`${OUT}.version`, 'utf8') === version) process.exit(0);
}

async function source(name) {
  const { url, sha256: expected } = SOURCES[name];
  const cached = `${CACHE}/${expected}`;
  if (existsSync(cached)) return readFileSync(cached);
  console.log(`Downloading ${name}`);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  const data = Buffer.from(await response.arrayBuffer());
  if (sha256(data) !== expected) throw new Error(`${name} is not the file expected`);
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(cached, data);
  return data;
}

/** The files in a ZIP archive, read through its central directory. */
function* unzip(zip) {
  const end = zip.lastIndexOf('PK\x05\x06', undefined, 'latin1');
  let at = zip.readUInt32LE(end + 16);
  for (let left = zip.readUInt16LE(end + 10); left > 0; left--) {
    const method = zip.readUInt16LE(at + 10);
    const size = zip.readUInt32LE(at + 20);
    const [name, extra, comment] = [28, 30, 32].map((field) =>
      zip.readUInt16LE(at + field),
    );
    const local = zip.readUInt32LE(at + 42);
    const start =
      local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    const packed = zip.subarray(start, start + size);
    yield {
      name: zip.toString('utf8', at + 46, at + 46 + name),
      data: method === 8 ? inflateRawSync(packed) : packed,
    };
    at += 46 + name + extra + comment;
  }
}

const SOUNDS = {
  AA: 'ɑ', AE: 'æ', AH: 'ʌ', AO: 'ɔ', AW: 'aʊ', AY: 'aɪ', B: 'b', CH: 'tʃ', D: 'd', DH: 'ð',
  EH: 'ɛ', ER: 'ɝ', EY: 'eɪ', F: 'f', G: 'ɡ', HH: 'h', IH: 'ɪ', IY: 'i', JH: 'dʒ', K: 'k',
  L: 'l', M: 'm', N: 'n', NG: 'ŋ', OW: 'oʊ', OY: 'ɔɪ', P: 'p', R: 'ɹ', S: 's', SH: 'ʃ',
  T: 't', TH: 'θ', UH: 'ʊ', UW: 'u', V: 'v', W: 'w', Y: 'j', Z: 'z', ZH: 'ʒ',
}; // prettier-ignore

/** ARPABET to IPA. Stress goes before the consonants that begin its syllable. */
function toIpa(sounds) {
  const out = [];
  let onset = 0;
  const vowels = sounds.filter((sound) => /\d/.test(sound)).length;
  for (const sound of sounds) {
    const stress = /\d/.exec(sound)?.[0];
    const name = sound.replace(/\d/, '');
    const ipa =
      stress === '0' ? ({ AH: 'ə', ER: 'ɚ' }[name] ?? SOUNDS[name]) : SOUNDS[name];
    if (stress === undefined) {
      out.push(ipa);
      continue;
    }
    // Between vowels, the last consonant or a cluster like "tr" belongs to this syllable.
    let start = out.length;
    if (onset === 0) start = 0;
    else if (start > onset) {
      start--;
      if (
        start > onset &&
        /^[lɹwj]$/.test(out[start]) &&
        /^[pbtdkɡfθ]$/.test(out[start - 1])
      )
        start--;
    }
    if (vowels > 1 && stress !== '0') out.splice(start, 0, stress === '1' ? 'ˈ' : 'ˌ');
    out.push(ipa);
    onset = out.length;
  }
  return out.join('');
}

const pronunciations = new Map();
for (const line of (await source('cmudict')).toString('utf8').split('\n')) {
  const [word, ...sounds] = line.replace(/ #.*/, '').trim().split(' ');
  if (word && !word.includes('(')) pronunciations.set(word, toIpa(sounds));
}

rmSync(`${OUT}.partial`, { force: true });
mkdirSync('src-tauri/resources', { recursive: true });
const db = new DatabaseSync(`${OUT}.partial`);
db.exec(`
  PRAGMA journal_mode = OFF;
  PRAGMA synchronous = OFF;
  CREATE TABLE synsets (id INTEGER PRIMARY KEY, definition TEXT, examples TEXT, members TEXT) STRICT;
  -- data: [[word, ipa, [[part of speech, [synset ids]]]]], as "May" and "may" share a key
  CREATE TABLE english (key TEXT PRIMARY KEY, data TEXT NOT NULL) STRICT, WITHOUT ROWID;
  -- Irregular forms only. Regular endings are worked out when looking a word up.
  CREATE TABLE forms (form TEXT, key TEXT, PRIMARY KEY (form, key)) STRICT, WITHOUT ROWID;
  -- data: [romanization, ipa, [[part of speech, [[gloss, rare?]]]]]
  CREATE TABLE khmer (word TEXT PRIMARY KEY, data TEXT NOT NULL) STRICT, WITHOUT ROWID;
  -- data: [[Khmer word, romanization, part of speech]], best first
  CREATE TABLE translations (key TEXT PRIMARY KEY, data TEXT NOT NULL) STRICT, WITHOUT ROWID;
  BEGIN;
`);

const PARTS = { n: 'noun', v: 'verb', a: 'adjective', s: 'adjective', r: 'adverb' };
const ids = new Map();
const idOf = (synset) => {
  if (!ids.has(synset)) ids.set(synset, ids.size + 1);
  return ids.get(synset);
};
const english = new Map();
const addForm = db.prepare('INSERT OR IGNORE INTO forms VALUES (?, ?)');
const addSynset = db.prepare('INSERT INTO synsets VALUES (?, ?, ?, ?)');

for (const { name, data } of unzip(await source('wordnet'))) {
  if (!name.endsWith('.json') || name.endsWith('frames.json')) continue;
  const contents = JSON.parse(data);
  if (!name.includes('/entries-')) {
    for (const [synset, { definition, example = [], members }] of Object.entries(
      contents,
    )) {
      const examples = example.map((text) =>
        typeof text === 'string' ? text : text.text,
      );
      addSynset.run(
        idOf(synset),
        definition.join('; '),
        examples.filter(Boolean).slice(0, 3).join('\n'),
        members.join('\n'),
      );
    }
    continue;
  }
  for (const [word, parts] of Object.entries(contents)) {
    const key = word.toLowerCase();
    // "n-1" and "n-2" are separate words that happen to be spelled the same.
    const spoken = Object.values(parts).flatMap(
      ({ pronunciation = [] }) => pronunciation,
    );
    const ipa = spoken[0]?.value ?? pronunciations.get(key) ?? '';
    const groups = Object.entries(parts).map(([part, { sense }]) => [
      PARTS[part[0]],
      sense.map(({ synset }) => idOf(synset)),
    ]);
    english.set(key, [...(english.get(key) ?? []), [word, ipa, groups]]);
    for (const { form = [] } of Object.values(parts)) {
      for (const irregular of form) addForm.run(irregular.toLowerCase(), key);
    }
  }
}
const addEnglish = db.prepare('INSERT INTO english VALUES (?, ?)');
for (const [key, data] of english) addEnglish.run(key, JSON.stringify(data));

// Khmer to English as it is, and English to Khmer by reading the glosses backwards.
const translations = new Map();
const addKhmer = db.prepare('INSERT INTO khmer VALUES (?, ?)');
for (const [word, roman, ipa, groups] of JSON.parse(
  readFileSync('data/khmer.json', 'utf8'),
)) {
  addKhmer.run(word, JSON.stringify([roman, ipa, groups]));
  for (const [part, senses] of groups) {
    senses.forEach(([gloss, rare], order) => {
      const meanings = gloss.replace(/\([^)]*\)/g, '').split(/[,;]/);
      meanings.forEach((meaning, position) => {
        const key = meaning
          .trim()
          .toLowerCase()
          .replace(/^(to|a|an|the) /, '');
        if (!key || key.split(' ').length > 3) return;
        const list = translations.get(key) ?? [];
        // A word whose first and only meaning this is translates it best.
        const score = order * 2 + position + meanings.length + (rare ? 10 : 0);
        if (!list.some((other) => other.word === word))
          list.push({ word, roman, part, score });
        translations.set(key, list);
      });
    });
  }
}
const addTranslation = db.prepare('INSERT INTO translations VALUES (?, ?)');
for (const [key, list] of translations) {
  const best = list.sort((a, b) => a.score - b.score || a.word.length - b.word.length);
  addTranslation.run(
    key,
    JSON.stringify(best.slice(0, 6).map(({ word, roman, part }) => [word, roman, part])),
  );
}
db.exec('COMMIT; VACUUM;');
db.close();
renameSync(`${OUT}.partial`, OUT);
writeFileSync(`${OUT}.version`, version);
console.log(
  `Dictionary: ${english.size} English and ${translations.size} translated words`,
);
