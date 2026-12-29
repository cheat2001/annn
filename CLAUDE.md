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
  `Platform` interface in `src/services/platform`; nothing else imports `@tauri-apps/*`.
  This keeps mobile possible and lets the interface run in a plain browser for tests.
- `src/features/<name>` holds screens and their logic, `src/components` shared pieces,
  `src/stores` Zustand stores (one per concern).
- Documents will sit behind one reader interface with an EPUB and a PDF engine.

### Adding a command

Write it in `src-tauri/src/commands`, register it in `lib.rs`, list it in `build.rs`,
allow it in `capabilities/default.json`, then add it to `Platform` and both implementations.

### Database

- Migrations are numbered SQL files in `src-tauri/migrations`, listed in
  `database/migrations.rs`. Never edit a released one; append another.
- A database that fails to open is reported and left untouched, never recreated.

## Decisions

- **EPUB: foliate-js**, vendored at a pinned commit, because EPUB.js is unmaintained.
  Do not install the npm package `foliate-js`: a third party published it.
- **PDF: PDF.js 6.** It needs Safari 18, so the minimum is macOS 15 and WebKitGTK 2.46.
- **Books stay where the reader keeps them.** ANNN stores a path and a content hash.
- **Never strip binaries** (`strip = "none"`): stripping can produce files macOS 27
  refuses to load. See `docs/spikes.md`.
- **English first**, but every visible string lives in `src/i18n/en.ts`.
- **Khmer has no spaces between words.** Use `Intl.Segmenter` for word selection, never
  whitespace, and test text features with Khmer.

## Security rules

- Book content is hostile. The Content Security Policy is what stops book scripts, because
  WebKit forces `allow-scripts` on the EPUB iframe. Never add `'unsafe-inline'`, `blob:` or
  `data:` to `script-src`.
- Give the window the fewest permissions that work.
- API keys go in the operating system's credential store only, and are never sent back to
  the interface.
- Run CLI tools with argument arrays, never a shell string. Never run commands an AI returns.
- The `e2e` feature embeds a WebDriver server. Never enable it in a release build.

## Design

- Tokens live in `src/styles/tokens.css`; components use no raw colours.
- Hanken Grotesk for the interface, Literata for titles and reading, Noto Serif Khmer for Khmer.
- `lamp` (amber) means light: the brand mark, the current page marker, the reading light.
- The mark is nested arches with a lamp lit inside.
- Quiet motion only, and none while reading. Respect reduced motion.

## Conventions

- No button without a working action, and no fake data. Say plainly what is not built yet.
- Errors reach the reader in plain words, with the technical message under "Details".
- Keep dependencies few. Comments explain why, not what.

## Checks

Run before calling anything done, and check exit codes rather than piped output:

```sh
pnpm format:check && pnpm lint && pnpm typecheck && pnpm test
pnpm test:ui                                  # Playwright, WebKit and Chromium
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
pnpm test:rust
pnpm test:desktop:build && pnpm test:desktop  # the real app window
```

Never call a feature or platform supported until its tests have passed there.
