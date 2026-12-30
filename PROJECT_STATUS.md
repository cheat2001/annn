# Project status

Last updated: 30 December 2026

**All eleven phases are built, and work on macOS.** On Windows and Linux the automated tests pass, but
nobody has used ANNN there by hand, so those downloads are early test versions.

## Works today

- **Library:** import by picker or drag and drop, metadata and covers, collections, favorites,
  search, filters, sorting, grid and list, editing details, custom covers, relocating moved files
- **Reader:** EPUB and PDF, resume, contents, search, text and page settings, PDF zoom and
  thumbnails, password-protected PDFs, keyboard shortcuts, full screen, controls that hide
- **Pinch to zoom:** two fingers on a trackpad, or Control and a mouse wheel, change the text size of
  an EPUB and the zoom of a PDF
- **Reading light:** eight positions, six amounts, six presets, saved presets. It fades as a real lamp
  does, shows the grain of the paper, and can fall through a window
- **Book on a table:** an EPUB as an open book with facing pages, a PDF as sheets, on oak, walnut or
  linen, with shadows that fall away from the light. A lamp or candle stands where the light comes
  from, with a cup and a pencil on the other side, and they can be hidden
- **One mood:** contents, notes, the assistant and every other panel take the page's color and light
- **Lettering:** the word អាន is drawn for ANNN, not set in a font
- **Deep Focus:** one key leaves only the book, by candlelight, in full screen, with a sound. The
  candle burns down to tell the time, and the end is announced only at the next page. It lies over
  the settings and never writes to them, so leaving it brings everything back
- **Focus:** ruler, spotlight, timer, generated background sounds, and a toolbar of a few chosen
  buttons with the others in a More menu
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

Two changes from the original roadmap: backup and export moved up to phase 6, when there were
notes worth losing, and reading sessions were recorded from phase 3 so statistics had history.

## Test results

Run on macOS 27.3, Apple silicon, on 29 December 2026. All passed.

| Suite                               | Tests |
| ----------------------------------- | ----- |
| Rust                                | 55    |
| Unit (Vitest)                       | 80    |
| Real app window, with real restarts | 40    |

The same tests ran on GitHub's machines for version 0.2.1, where an installed copy also updated itself
to a newer version on each system:

| System       | App window tests                                                         |
| ------------ | ------------------------------------------------------------------------ |
| macOS 15     | 40 passed                                                                |
| Windows 2025 | 38 passed. 2 for reading aloud skipped, because the machine has no sound |
| Ubuntu 24.04 | 38 passed. 2 for reading aloud skipped, because WebKitGTK cannot speak   |

The desktop tests include a hostile EPUB, which ran no scripts and opened no connection.
Every screen was checked with axe, in both themes, and had no detectable accessibility problems. That
finds many problems, but not all: ANNN has not been tried with a screen reader.

| Measured on this Mac                        | Result                                      |
| ------------------------------------------- | ------------------------------------------- |
| Opening a 2,000-page PDF                    | 0.15 to 0.25 s                              |
| Scrolling it for 20 s                       | 17 ms a frame, with the light on or off     |
| Scrolling a PDF on the table, light on      | 17 ms a frame, the same as the plain page   |
| Memory while scrolling it                   | 250 to 280 MB, then steady                  |
| Memory with 40 large pictures in a PDF      | Up to 775 MB, not freed right after closing |
| Opening a 300 KB EPUB chapter               | 1.3 s                                       |
| Opening a 1.7 MB EPUB chapter, very unusual | 8 s                                         |

## Security review

A separate review of the code on 29 December 2026 found one serious problem and several smaller ones.
Fixed, each with a test unless noted:

- A backup made to do harm could run a program without asking. It is now refused.
- A backup could make ANNN delete or copy a file outside its folder.
- Code injected into the window could have named any book file or changed a program's arguments.
  Files must now be picked by the reader, and a system dialog shows the full command. That dialog
  is turned off in tests, so it has not been tried by hand.
- A book could make WebKit connect to a server ahead of time, which revealed that it was opened.

No known vulnerabilities were found in the packages ANNN uses (npm audit and OSV).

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
- On Windows, reading aloud has never been heard: the voice fails on GitHub's machines, and ANNN says
  so. On Linux it is not available.
- Copies from 0.2.0 and before cannot update themselves. Neither can a `.deb`: it says so, and opens the
  download page.
- On Windows, the installer hung once during a test of the update, before it waited for the old version
  to end. It never happened again in 58 more updates, 34 of them without that wait, so the cause is not
  known.
- A build made on someone's own computer holds that computer's folder names. Publish only what
  GitHub builds.
- The macOS app is signed only locally and not notarized, so macOS stops a downloaded copy until the
  reader chooses Open Anyway.
- The bundle identifier `app.annn.reader` is provisional. Changing it later moves the data
  folder, so settle it before the first public release.
- Agreeing to send text to an AI is asked in ANNN's window and recorded in Rust. Code injected into
  the window could agree in the reader's place. No way to inject any was found.
- Pinching was tested with the events macOS sends, not with real fingers, and Control with a mouse
  wheel only in unit tests.
- Turning a page on the table is instant. There is no page curl, because the page never moves while
  reading. Only a candle flame and steam move, on the table beside it.
- Not tried by hand: background sounds by ear, dropping files on the window, and
  whether the title bar sits clear of the window's buttons.

## Decisions

Recorded in `CLAUDE.md`, with evidence in `docs/spikes.md`.

## Next

1. Have someone use ANNN on a real Windows and a real Linux computer, reading aloud included.
2. Settle the bundle identifier, then sign the macOS app with an Apple certificate and notarize it.
3. Try the assistant with real Claude and OpenAI keys, and ANNN with a screen reader.
4. Read whole books in it, and fix what gets in the way.
