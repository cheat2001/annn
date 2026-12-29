# Security

## Reporting a problem

Please report security problems privately, with "Report a vulnerability" on the repository's
Security tab, not in a public issue. Say what an attacker could do and how to reproduce it. A small
sample book or backup helps a lot.

ANNN is in early development, so only the newest version gets fixes.

## What ANNN protects against

- **Books.** EPUB and PDF files are treated as hostile. Their scripts do not run, and opening one
  contacts no server.
- **Backups and notes files.** A backup made by someone else cannot choose a program to run, agree
  to send text anywhere, or point ANNN at files outside its own folder for deletion.
- **AI services and tools.** Text from a book is sent only after you agree, once for each place it
  goes. Command-line tools run without a shell, in an empty folder, with their own abilities
  turned off. ANNN never runs anything an AI answers.
- **API keys.** They are kept in the system's credential store and never shown again.

- **Updates.** ANNN looks for new versions only if you agree or ask. It installs one only if it was
  signed with ANNN's own key, for the version it claims to be. The key is not in this repository.

## What it does not protect against

- Other programs running as you, which can read your library and books.
- What an AI service does with the text you agreed to send.
- The library and its backups are not encrypted.
