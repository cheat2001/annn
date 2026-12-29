# ANNN (អាន)

A local-first desktop reader for EPUB and PDF. The name is Khmer for "to read".
Tagline: "A peaceful world of reading." Open source, MIT.

Read `PROJECT_STATUS.md` before starting work and update it after every milestone.
Technical findings that shaped decisions are in `docs/spikes.md`.

## Principles

1. Reading comes first. The page matters more than the controls.
2. Local-first. No account, backend, analytics or required network access.
3. AI is optional. Nothing leaves the computer without explicit consent.
4. Never sacrifice reading performance for visual effects.

## Architecture

- **Rust (`src-tauri/`) owns** SQLite, files, credentials, AI requests and CLI processes.
- **React (`src/`) owns** the interface. It reaches the device only through the
  `platform` object in `src/services/platform`; nothing else imports `@tauri-apps/*`.
  This keeps mobile possible. Unit tests replace its methods with mocks.
- `src/features/<name>` holds screens and their logic, `src/components` shared pieces,
  `src/stores` Zustand stores (one per concern).
- Both formats sit behind the `Engine` interface in `src/services/document/types.ts`, with an
  EPUB and a PDF engine. The reader screen never asks which one it has, except for style panels.
- Books and covers reach the interface through `annn://localhost/book/<id>` and
  `/cover/<id>`, so it can only name books in the library, never paths.
- Preferences Rust needs are columns; settings only the interface uses are JSON under
  `ui.<key>`, with defaults in `src/stores/settings.ts`.

### Adding a command

Write it in `src-tauri/src/commands`, run `pnpm commands` to register and allow it, then add it
to `platform`.

### Database

- Migrations are numbered SQL files in `src-tauri/migrations`, listed in
  `database/migrations.rs`. Never edit a released one; append another.
- A database that fails to open is reported and left untouched, never recreated.

## Decisions

- **The dictionary is a built file.** `pnpm dictionary` makes it from pinned open sources (see
  `data/README.md`); Rust checks need it, so run `pnpm dictionary` once after cloning.
- **EPUB: foliate-js**, vendored at a pinned commit, because EPUB.js is unmaintained.
  Do not install the npm package `foliate-js`: a third party published it.
- **PDF: PDF.js 6, in its `legacy` build.** The usual build needs functions that WebKit on macOS 15
  lacks, and it fails only there. The minimum is macOS 15 and WebKitGTK 2.46.
- **Books stay where the reader keeps them.** ANNN stores a path and a content hash.
- **Never strip binaries** (`strip = "none"`): stripping can produce files macOS 27
  refuses to load. See `docs/spikes.md`.
- **English first**, but every visible string lives in `src/i18n/en.ts`.
- **Khmer has no spaces between words.** Use `Intl.Segmenter` for word selection, never
  whitespace, and test text features with Khmer.

- **AI answers are text.** Providers get no tools, answers are parsed into plain blocks, never
  HTML or links, and a reference opens only if that part of the book was really shared.
- **Consent is per destination**, checked in Rust, and cleared when the destination changes or a
  backup is restored. Only an Ollama model that runs on this computer counts as local.

- **Updates** come from `latest.json` on the newest GitHub release. ANNN looks only once the reader
  agrees, and speaks of it only in the library and Settings, never in a book. The signing key is in
  `~/.tauri/annn.key` and the repository's secrets, and only tags use it. If it is lost, no copy can
  update again. Never print it, and never change `pubkey` in `tauri.conf.json`.
- **To release:** set the version in `package.json`, `tauri.conf.json` and `Cargo.toml`, write the
  changelog, push, wait for CI, then push a tag `v<version>`. CI prepares a signed draft. Check its
  files, write its notes and publish it as the latest. Never publish a build made on your own
  computer: it holds folder names.

- **Only voices on the device** (`localService`) read aloud. Others send the text to a server.

## Security rules

- Book content is hostile. The Content Security Policy is what stops book scripts, because
  WebKit forces `allow-scripts` on the EPUB iframe. Never add `'unsafe-inline'`, `blob:` or
  `data:` to `script-src`.
- Give the window the fewest permissions that work.
- API keys go in the operating system's credential store only, and are never sent back to
  the interface.
- Run CLI tools with argument arrays, never a shell string. Never run commands an AI returns.
- Books can try to steer an AI tool. In `src-tauri/src/cli`, each tool runs in an empty folder with
  its own tools off, `@` is replaced (Claude Code and Gemini read files named after it), and the
  text starts with ANNN's words (Aider runs a message that starts with `!`). After changing any of
  this, run `real_tools_answer_without_reading_files` for each tool.
- Books are read and programs are run only if the reader picked them in the system's dialog or
  dropped them (`commands/picked.rs`). A program's full command is confirmed in a system dialog.
- Backups are hostile too. `restore` accepts only ANNN's exact tables, without triggers, and
  clears consent and programs. Only files directly in the books folder count as ANNN's copies.
- The policy cannot stop `<link rel="preconnect">`, nor the connection Chromium (Windows) opens for a
  frame it then blocks. `epub-guard.ts` removes both, so a new way to show book content must go
  through it as well.
- The `e2e` feature embeds a WebDriver server. Never enable it in a release build.

## Design

- Tokens live in `src/styles/tokens.css`; components use no raw colours. The theme can be set on
  any element with `data-theme`, because a book's page can differ from the app.
- The reading light multiplies the page's colour, so ink stays dark under it. Text must keep a
  contrast of 4.5 everywhere, whatever the settings; `lighting.ts` limits them.
- Anything drawn over text (paper grain, the curve into the spine) must fit in `SHADE` in
  `lighting.ts`, which the contrast limits count on. The table pictures come from
  `scripts/desks.py`, and the things lying on it from `scripts/things.py`.
- Hanken Grotesk for the interface, Literata for titles and reading, Noto Serif Khmer for Khmer.
- `lamp` (amber) means light: the brand mark, the current page marker, the reading light.
- The mark is nested arches with a lamp lit inside. The word អាន is drawn in `Word.tsx`; never set it
  in a font where it stands for ANNN.
- While a book is open, `page-theme.ts` derives the panels' colours from the page and its light, so
  opening one never breaks the mood. Do not give a reader panel colours of its own.
- Every screen passes axe in both themes (`accessible.test.mjs`). Add new screens to that test.
- Deep Focus (`features/focus/deep.ts`) covers the settings through `roomFor` and never writes them.
- Quiet motion only, and none while reading, except the candle flame and steam on the table, which
  the reader can stop. The page and its light never move. Respect reduced motion.

## Conventions

- No button without a working action, and no fake data. Say plainly what is not built yet.
- Errors reach the reader in plain words, with the technical message under "Details".
- Keep dependencies few. Comments explain why, not what.

## Checks

Run before calling anything done, and check exit codes rather than piped output:

```sh
pnpm format:check && pnpm lint && pnpm typecheck && pnpm test
pnpm dictionary                               # once; the Rust checks need its file
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
pnpm test:rust
pnpm test:desktop:build && pnpm test:desktop  # the real app window
pnpm test:update                              # after changing how ANNN updates itself
```

Never call a feature or platform supported until its tests have passed there.
