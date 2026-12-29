# ANNN · អាន

**A peaceful world of reading.**

ANNN is an open-source desktop reader for EPUB and PDF books. The name comes from the Khmer
word អាន, "to read". Your books, notes and progress stay on your computer.

**[Website](https://annn-app.web.app)** · **[Download](https://github.com/cheat2001/annn/releases)**

![A book open on an oak table in ANNN](docs/screenshots/table.png)

| The library, with sample books               | Looking up a word                                  |
| -------------------------------------------- | -------------------------------------------------- |
| ![The library](docs/screenshots/library.png) | ![The dictionary](docs/screenshots/dictionary.png) |

> **Early development.** [PROJECT_STATUS.md](PROJECT_STATUS.md) lists what works today, and what
> has not been tested.

## Features

- A library for EPUB and PDF with covers, collections, favorites and search. Books stay where
  you keep them, unless you ask ANNN to keep a copy.
- A quiet reader: fonts, spacing, page colors, contents, search, and controls that hide
- A reading light, with presets such as candlelight and morning sunlight
- A book on a table, with facing pages, a lamp or candle, and shadows that follow the light
- Deep Focus: one key leaves only the book and a candle, which burns down to tell the time
- A reading ruler, spotlight, focus timer and background sounds
- Highlights, notes and bookmarks, with backup and export
- An offline dictionary for English and Khmer, and saved words with spaced repetition
- An optional AI assistant: Claude, OpenAI, Ollama or a compatible service. It asks before
  sending anything, and shows how much of the book it was given
- Or AI command-line tools you already have: Claude Code, Codex CLI, Aider and others
- Reading aloud with your system's voices, marking each word on the page
- Reading history that only you can see
- Updates inside the app, if you want them

## Privacy

ANNN has no account, no tracking and no server of its own. It uses the network only when you set up
an AI service or tool and agree to send it text, when you let it look for new versions on GitHub, or
when you open a web link, which goes to your browser. Backups are ordinary files that you choose where to keep. [SECURITY.md](SECURITY.md) has
the details.

## Platforms

| Platform           | Status                                                                                                                                                     |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| macOS 15 and later | Passes all tests, on Apple silicon                                                                                                                         |
| Windows 64-bit     | Early test version. Passes the tests that can run on GitHub's machines, which have no sound, so reading aloud is untested. Nobody has tried it by hand yet |
| Linux 64-bit       | Early test version, built on Ubuntu 24.04. Needs WebKitGTK 2.46 or later. Passes the tests, but cannot read aloud. Nobody has tried it by hand yet         |

The app is on the [releases page](https://github.com/cheat2001/annn/releases). It is not registered with
Apple or Microsoft yet, so your system may stop it the first time. On a Mac, close the warning, then
choose Open Anyway in System Settings, under Privacy & Security. On Windows, choose More info, then
Run anyway.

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

`pnpm test:update` installs a copy and lets it update itself. It takes two builds.

Built with Tauri 2, Rust, SQLite, React, TypeScript, Vite and Tailwind CSS.

## Contributing

Issues and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) explains how to start.

## License

[MIT](LICENSE). The fonts, dictionary and software inside ANNN have their own licenses, which are in
Settings, under Licenses. The Khmer dictionary data stays under CC BY-SA 4.0; see
[data/README.md](data/README.md).
