// Condenses Wiktionary's Khmer entries, as extracted by kaikki.org, into data/khmer.json.
// Only needed to refresh that file: node scripts/khmer.mjs <kaikki.org-dictionary-Khmer.jsonl>
import { readFileSync, writeFileSync } from 'node:fs';

const SKIP = new Set(['no-gloss', 'misspelling', 'letter', 'diacritic', 'morpheme']);
const RARE = new Set(['archaic', 'obsolete', 'rare', 'poetic', 'literary', 'dialectal']);

const words = new Map();
for (const line of readFileSync(process.argv[2], 'utf8').split('\n')) {
  if (!line) continue;
  const { word, pos, senses = [], forms = [], sounds = [] } = JSON.parse(line);
  if (!/\p{Script=Khmer}/u.test(word) || ['character', 'suffix', 'prefix'].includes(pos))
    continue;
  const kept = senses
    .filter(({ glosses, tags = [] }) => glosses && !tags.some((tag) => SKIP.has(tag)))
    .map(({ glosses, tags = [] }) => {
      const rare = tags.some((tag) => RARE.has(tag));
      return rare ? [glosses.at(-1), 1] : [glosses.at(-1)];
    });
  if (kept.length === 0) continue;
  const entry = words.get(word) ?? { roman: '', ipa: '', groups: [] };
  // Some romanizations are labelled; others are only recognisable by their letters.
  entry.roman ||=
    (
      forms.find(({ tags }) => tags?.includes('romanization')) ??
      forms.find(({ form, tags }) => !tags && !/\p{Script=Khmer}/u.test(form))
    )?.form ?? '';
  entry.ipa ||= sounds.find(({ ipa }) => ipa)?.ipa ?? '';
  entry.groups.push([pos, kept]);
  words.set(word, entry);
}
const lines = [...words]
  .sort(([a], [b]) => (a < b ? -1 : 1))
  .map(([word, { roman, ipa, groups }]) => JSON.stringify([word, roman, ipa, groups]));
writeFileSync('data/khmer.json', `[\n${lines.join(',\n')}\n]\n`);
console.log(`${lines.length} words`);
