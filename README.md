# ANNN · អាន

**A peaceful world of reading.**

ANNN is an open-source desktop reader for EPUB and PDF books. The name comes from the Khmer
word អាន, "to read". Your books, notes and progress stay on your computer.

![The ANNN welcome screen](docs/screenshots/welcome.png)

> **Early development.** ANNN can't open books yet. This version is the foundation: the app
> window, light and dark themes, and local storage. [PROJECT_STATUS.md](PROJECT_STATUS.md)
> lists what works today.

## Planned

- A personal library for EPUB and PDF
- An ambient reading light, with presets such as candlelight and morning sun
- A reading ruler, spotlight and focus timer
- Highlights, notes, bookmarks and a vocabulary list
- A dictionary that works without AI
- An optional AI reading assistant, cloud or local, that asks before sending anything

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
pnpm app         # run the app with live reload
pnpm app:build   # build an installer
pnpm dev         # run only the interface, in a browser
```

Tests:

```sh
pnpm test                                      # unit tests
pnpm exec playwright install webkit chromium   # once
pnpm test:ui                                   # interface tests in a browser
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
