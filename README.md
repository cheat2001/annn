# ANNN · អាន

**A peaceful world of reading.**

ANNN is an open-source desktop reader for EPUB and PDF books. The name comes from the Khmer
word អាន, "to read". Your books, notes and progress stay on your computer.

![The ANNN welcome screen](docs/screenshots/welcome.png)

> **Early development.** [PROJECT_STATUS.md](PROJECT_STATUS.md) lists what works today.

## Features

- A library for EPUB and PDF with covers, collections, favorites and search. Books stay where
  you keep them, unless you ask ANNN to keep a copy.
- A quiet reader: fonts, spacing, page colors, contents, search, and controls that hide
- A reading light, with presets such as candlelight and morning sunlight
- A reading ruler, spotlight, focus timer and background sounds
- Highlights, notes and bookmarks, with backup and export
- An offline dictionary for English and Khmer, and saved words with spaced repetition
- An optional AI assistant: Claude, OpenAI, Ollama or a compatible service. It asks before
  sending anything, and shows how much of the book it was given
- Or AI command-line tools you already have: Claude Code, Codex CLI, Aider and others
- Reading aloud with your system's voices, marking each word on the page
- Reading history that only you can see

## Platforms

| Platform           | Status                                             |
| ------------------ | -------------------------------------------------- |
| macOS 15 and later | Builds and passes tests on Apple silicon           |
| Windows            | Not tested yet                                     |
| Linux              | Not tested yet (will need WebKitGTK 2.46 or later) |

There are no installers to download yet, so ANNN has to be built from source.

## Development

You need [Node.js](https://nodejs.org) 22 or later, [pnpm](https://pnpm.io) 10,
[Rust](https://rustup.rs) 1.88 or later, and the
[Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your system.

```sh
pnpm install
pnpm dictionary  # once: downloads and builds the offline dictionary
pnpm app         # run the app with live reload
pnpm app:build   # build an installer
```

Tests:

```sh
pnpm test                                      # unit tests
pnpm test:rust                                 # Rust tests
pnpm test:desktop:build && pnpm test:desktop   # tests in the real app window
```

Built with Tauri 2, Rust, SQLite, React, TypeScript, Vite and Tailwind CSS.

## Contributing

Issues and pull requests are welcome. Please read [CLAUDE.md](CLAUDE.md) first: it describes
the architecture, conventions and security rules for everyone, not only for AI tools. Keep
changes small, add tests for behaviour that matters, and run the checks listed there.

## License

[MIT](LICENSE). The bundled fonts (Hanken Grotesk, Literata and Noto Serif Khmer) are
licensed under the SIL Open Font License 1.1.
