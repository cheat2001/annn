# Project status

Last updated: 29 December 2026

**Current milestone:** 9, AI command-line tools. Phases 1 to 8 work on macOS. Windows and Linux are
unverified.

## Works today

- **Library:** import by picker or drag and drop, metadata and covers, collections, favorites,
  search, filters, sorting, grid and list, editing details, custom covers, relocating moved files
- **Reader:** EPUB and PDF, resume, contents, search, text and page settings, PDF zoom and
  thumbnails, password-protected PDFs, keyboard shortcuts, full screen, controls that hide
- **Reading light:** eight positions, six amounts, six presets, saved presets
- **Focus:** ruler, spotlight, timer, generated background sounds, customizable toolbar
- **Notes:** highlights in four colors, notes, bookmarks, a searchable notes screen. When a book's
  file changes, each one is checked against its words, and marked for review if they are gone
- **Data:** backup, restore, integrity check, Markdown and JSON export, JSON import
- **Dictionary:** offline English definitions with pronunciation, examples and synonyms; Khmer to
  English and English to Khmer from Wiktionary. Other languages are not covered
- **Words:** saved words with their sentence, spaced repetition reviews, CSV export
- **AI assistant (optional):** Claude, OpenAI, Ollama and services like OpenAI's. Explains,
  simplifies and translates passages; summarizes, connects and questions chapters. The reader
  chooses how much of the book is shared and agrees once for each place text goes. Answers point
  to parts of the book that were really shared, and mark what comes from beyond it
- Reading time is recorded for the statistics that come in phase 10

## Not built yet

| Phase | Scope                         |
| ----- | ----------------------------- |
| 9     | AI command-line tools         |
| 10    | Text-to-speech and statistics |
| 11    | Quality and release           |

Two changes from the original roadmap: backup and export moved up to phase 6, when there are
notes worth losing, and reading sessions are recorded from phase 3 so statistics have history.

## Test results

Run on macOS 27.3, Apple silicon, on 29 December 2026. All passed.

| Suite                               | Tests |
| ----------------------------------- | ----- |
| Rust                                | 46    |
| Unit (Vitest)                       | 44    |
| Real app window, with real restarts | 20    |

The desktop tests include a hostile EPUB, which ran no scripts and made no network requests.
Scrolling a 2,000-page PDF took a median of 17 ms a frame with the reading light on or off.

The assistant was tested in the real window against a stand-in for the Claude and OpenAI APIs,
and with a real model running in Ollama. Saving a key in the real macOS Keychain was tested too.

## Known issues and gaps

- Claude and OpenAI have not been tried with real keys, only against a stand-in for their APIs.
- Because the app is unsigned, macOS may ask again for access to saved API keys after an update.

- `.github/workflows/ci.yml` has never run. Windows and Linux are untested until it passes.
- The macOS app is not signed or notarized, so macOS will warn anyone who downloads it.
- The bundle identifier `app.annn.reader` is provisional. Changing it later moves the data
  folder, so settle it before the first public release.
- No accessibility audit yet, only keyboard and small-window tests.
- Very long EPUB chapters take about 2 s to open.
- PDF memory growth on very large files has not been measured in the finished reader.

## Decisions

Recorded in `CLAUDE.md`, with evidence in `docs/spikes.md`.

## Next

Phase 9: using AI command-line tools that are already installed.
