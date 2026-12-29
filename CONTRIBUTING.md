# Contributing

Thank you for helping. Issues and pull requests are both welcome.

1. Read [CLAUDE.md](CLAUDE.md). It describes the architecture, conventions and security rules for
   everyone, not only for AI tools.
2. For anything larger than a fix, open an issue first, so we can agree on the idea.
3. Keep each change small, and add tests for behaviour that matters.
4. Run the checks listed at the end of `CLAUDE.md`.

Reading comes first in ANNN. Features that interrupt it, need an account, or send data anywhere
without asking will not be accepted.

Especially useful now: testing on Windows and Linux, and with books in languages other than
English and Khmer. Please do not attach books that are under copyright.

## The website

`website/` is one static page about ANNN, without scripts. `pnpm website` builds it into
`website/dist`, and `firebase deploy --only hosting` from that folder puts it online. Its pictures
must be real pictures of the app.

## Making a release

1. Update the version in `package.json`, `src-tauri/Cargo.toml` and `src-tauri/tauri.conf.json`,
   and describe the changes in `CHANGELOG.md`.
2. Push a tag such as `v0.1.0`. CI runs every check and keeps the installers with its results.
3. Install and try each one on a real computer, then attach them to a GitHub release.

The installers are signed only locally, not with an Apple certificate. See the known issues in `PROJECT_STATUS.md`.
