# Project status

Last updated: 29 December 2026

**Current milestone:** 1, Foundation. Complete on macOS. Windows and Linux are unverified.

## Works today

- Desktop app with loading, welcome, library (empty) and settings screens
- System, light and dark themes, applied to the native window as well
- SQLite storage with versioned migrations; preferences survive a restart
- Clear errors when the database is damaged, unreadable or from a newer version, with retry
- Brand mark, app icon, design tokens, and bundled Latin and Khmer fonts
- macOS app (8.5 MB) and disk image (3.6 MB) for Apple silicon

## Not built yet

Everything else. The library cannot import books, and nothing can be read.

| Phase | Scope                                                           |
| ----- | --------------------------------------------------------------- |
| 2     | Personal library: import, metadata, covers, collections, search |
| 3     | EPUB and PDF reader, progress, customization, session recording |
| 4     | Ambient reading light                                           |
| 5     | Focus tools                                                     |
| 6     | Highlights, notes, bookmarks, plus backup, restore and export   |
| 7     | Dictionary (English definitions first) and vocabulary           |
| 8     | AI assistant                                                    |
| 9     | AI command-line tools                                           |
| 10    | Text-to-speech and statistics                                   |
| 11    | Quality and release                                             |

Two changes from the original roadmap: backup and export moved up to phase 6, when there are
notes worth losing, and reading sessions are recorded from phase 3 so statistics have history.

## Test results

Run on macOS 27.3, Apple silicon, on 29 December 2026. All passed.

| Suite                               | Tests                     |
| ----------------------------------- | ------------------------- |
| Rust                                | 9                         |
| Unit (Vitest)                       | 6                         |
| Interface (Playwright)              | 3, in WebKit and Chromium |
| Real app window, with real restarts | 3, repeated 8 times       |

The release build was also launched and created its database.

## Known issues and gaps

- `.github/workflows/ci.yml` has never run. Windows and Linux are untested until it passes.
- The macOS app is not signed or notarized, so macOS will warn anyone who downloads it.
- The bundle identifier `app.annn.reader` is provisional. Changing it later moves the data
  folder, so settle it before the first public release.
- No accessibility audit yet, only keyboard and small-window tests.
- From the spikes: very long EPUB chapters take about 2 s to open, and PDF memory growth needs
  a limit test in phase 3.

## Decisions

Recorded in `CLAUDE.md`, with evidence in `docs/spikes.md`.

## Next

Phase 2, Personal Library:

1. Vendor foliate-js at the pinned commit, with the reader policy and the hostile book test.
2. Import by file picker and drag and drop, storing path and content hash.
3. Read metadata and covers without blocking the window.
4. Grid and list views, search, sorting, collections and favorites.
