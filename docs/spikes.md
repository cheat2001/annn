# Foundation spikes

Throwaway experiments run on 29 December 2026 to test the riskiest choices before building on
them. Everything here ran in the real Tauri window on macOS 27.3, Apple silicon, in a debug
build. The test books were generated, so timings show feasibility and are not benchmarks. The
spike code is not in the repository.

## EPUB: foliate-js

Commit `78914aef4466eb960965702401634c2cb348e9b1` of
[johnfactotum/foliate-js](https://github.com/johnfactotum/foliate-js).

| Check                                                          | Result                |
| -------------------------------------------------------------- | --------------------- |
| CFI finds the same text after changing font size and reopening | Yes                   |
| Reading position moves after a font size change                | 0.2% of the book      |
| Jump to a CFI inside the open chapter                          | 2 ms                  |
| Page turn, median                                              | 103 ms                |
| Open a very long chapter (1,500 paragraphs)                    | 2.0 s                 |
| `Intl.Segmenter` splits a Khmer sentence into words            | Yes, 6 sensible words |

**Take forward:** very long chapters need a visible loading state, and page turns should be
profiled in phase 3.

## Hostile EPUB

A book that tries inline, packaged and remote scripts, event handlers, SVG scripts, nested
frames, `javascript:` links, form submission, a redirect, and remote images, styles and video.

|                    | No protection (control) | With our policy |
| ------------------ | ----------------------- | --------------- |
| Scripts that ran   | 7                       | 0               |
| Network requests   | 10                      | 0               |
| Chapter text shown | Yes                     | Yes             |

The control ran in Playwright's WebKit without a policy. The reader needs this policy, which is
looser than the one the app ships today. Apply it when the EPUB engine lands:

```
default-src 'self'; script-src 'self'; worker-src 'self';
style-src 'self' 'unsafe-inline' blob:; img-src 'self' blob: data:;
font-src 'self' blob: data:; media-src 'self' blob:; frame-src blob:;
connect-src 'self' ipc: http://ipc.localhost asset: http://asset.localhost blob:;
object-src 'none'; base-uri 'none'; form-action 'none'
```

It also needs `"dangerousDisableAssetCspModification": ["style-src"]`, because Tauri otherwise
adds a nonce that disables `'unsafe-inline'` styles. This hostile book must become a permanent
desktop test in the same change. _(Done: see `tests/desktop/books.test.mjs`.)_

## PDF: PDF.js 6.5.438

A generated 207 MB, 2,000-page PDF, read in ranges through Tauri's asset protocol, keeping one
page in the document at a time.

| Check                              | Result          |
| ---------------------------------- | --------------- |
| Open                               | 315 ms          |
| First page, including text         | 325 ms          |
| Jump to page 1,500                 | 40 ms           |
| Draw a page, median and worst      | 33 ms and 95 ms |
| Web process memory, before         | 82 MB           |
| Web process memory, 62 pages later | 454 MB          |

**Take forward:** memory grew by about 370 MB and we did not test whether it levels off. Phase 3
needs a memory limit test. PDF.js 6 targets Safari 18 even in its legacy build, which sets our
minimum at macOS 15.

## Stripped binaries fail to load on macOS 27

Builds failed with `mis-aligned LINKEDIT string pool`. Every compiler plugin whose string table
was not 8-byte aligned failed to load, and every aligned one loaded. Turning stripping off left
none misaligned. Alignment depends on file size, so a stripped release could break after an
unrelated change. Revisit when the Rust toolchain or linker fixes it.

## Testing the real window

Playwright cannot drive WKWebView. The `e2e` feature embeds `tauri-plugin-wdio-webdriver`, and
`tests/desktop` talks to it with plain `webdriverio`. We dropped `@wdio/tauri-service`: it waits
for a second plugin that needs broader permissions in the app.
