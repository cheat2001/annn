# Project status

Last updated: 29 December 2026

**Current milestone:** 11, quality and release. Phases 1 to 10 work on macOS. Windows and Linux are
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
- **AI command-line tools:** Claude Code, Codex CLI, Gemini CLI, Aider, or any program that reads
  a question and prints an answer. Found automatically or chosen by file, with a time limit and
  Stop. See the table below for what was really tested
- **Reading aloud:** a selection, paragraph, chapter or the whole book, with the system's own voices.
  Pause, skip, speed, a voice for each language, and the sentence and word marked on the page
- **Reading history:** time by day and by book, days in a row, usual time of day. Recording and
  patterns can each be turned off, and the history deleted

## Not built yet

| Phase | Scope               |
| ----- | ------------------- |
| 11    | Quality and release |

Two changes from the original roadmap: backup and export moved up to phase 6, when there are
notes worth losing, and reading sessions are recorded from phase 3 so statistics have history.

## Test results

Run on macOS 27.3, Apple silicon, on 29 December 2026. All passed.

| Suite                               | Tests |
| ----------------------------------- | ----- |
| Rust                                | 51    |
| Unit (Vitest)                       | 56    |
| Real app window, with real restarts | 25    |

The desktop tests include a hostile EPUB, which ran no scripts and made no network requests.
Scrolling a 2,000-page PDF took a median of 17 ms a frame with the reading light on or off.

The assistant was tested in the real window against a stand-in for the Claude and OpenAI APIs,
and with a real model running in Ollama. Saving a key in the real macOS Keychain was tested too.

Command-line tools, each asked a real question through ANNN, including one that told it to read a
file it should not reach:

| Tool        | Version | Result                                                      |
| ----------- | ------- | ----------------------------------------------------------- |
| Claude Code | 2.1.358 | Answered. Could not read the file                           |
| Codex CLI   | 0.152.1 | Answered. Could not read the file                           |
| Aider       | 0.86.2  | Answered, with a small local model. Did not reveal the file |
| Gemini CLI  | 0.54.4  | **No answer.** Google rejected its personal account sign-in |

Gemini's answers were only tested with a stand-in that prints its documented format.

## Known issues and gaps

- Reading aloud depends on the voices a system has. macOS has no Khmer voice, so ANNN says so and
  skips Khmer text. Online voices are never used, because they send the text away. Linux may have
  no voices at all.
- In PDFs, page headers and numbers are read aloud too, and a sentence that crosses a page is
  read in two parts.

- ANNN turns off the tools' abilities with their own switches. A new version of a tool may add
  one that ANNN does not know, so test again when they change much.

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

Phase 11: security, accessibility and performance review, installers and release documents.
