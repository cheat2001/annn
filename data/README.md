# Dictionary data

`scripts/dictionary.mjs` builds ANNN's offline dictionary from three open sources. The built
file, `src-tauri/resources/dictionary.db`, is not in the repository.

| Source                                                                            | Used for                  | License               |
| --------------------------------------------------------------------------------- | ------------------------- | --------------------- |
| [Open English WordNet 2026](https://en-word.net)                                  | English definitions       | CC BY 4.0             |
| [CMU Pronouncing Dictionary](https://github.com/cmusphinx/cmudict)                | English pronunciations    | BSD-style (see below) |
| [Wiktionary](https://en.wiktionary.org), through [kaikki.org](https://kaikki.org) | Khmer, in both directions | CC BY-SA 4.0 and GFDL |

`khmer.json` is a condensed copy of Wiktionary's Khmer entries, taken on 29 December 2026 and
made with `scripts/khmer.mjs`. It stays under Wiktionary's license, not ANNN's. Each line is a
word, its romanization, its pronunciation, and its senses by part of speech; a `1` after a
sense marks one that is rare or old.

Open English WordNet is based on Princeton WordNet, copyright 2006 Princeton University.

CMUdict is copyright (C) 1993-2015 Carnegie Mellon University. All rights reserved.
Redistribution is permitted provided its copyright notice, conditions and disclaimer are kept;
they are at <https://github.com/cmusphinx/cmudict/blob/master/LICENSE>.
