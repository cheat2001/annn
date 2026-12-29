# foliate-js

From <https://github.com/johnfactotum/foliate-js>, commit
`78914aef4466eb960965702401634c2cb348e9b1` (1 May 2026), MIT license.

Vendored because its API is unstable and it publishes no releases. The npm package called
`foliate-js` belongs to someone else.

Only the EPUB modules are here, with two changes:

- `view.js`: `makeBook` opens EPUB files only.
- `epub.js`: the loader sends a `document` event with each parsed page, which
  `src/services/document/epub-guard.ts` uses to remove what could contact a server.

To update, copy the same files from a newer commit, reapply both changes, and run the desktop
tests, which include the hostile book.
