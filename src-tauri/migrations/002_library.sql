CREATE TABLE books (
    id             INTEGER PRIMARY KEY,
    content_hash   TEXT NOT NULL UNIQUE,
    path           TEXT NOT NULL,
    -- 1 when ANNN made its own copy, which it may delete with the book.
    managed        INTEGER NOT NULL DEFAULT 0 CHECK (managed IN (0, 1)),
    format         TEXT NOT NULL CHECK (format IN ('epub', 'pdf')),
    file_size      INTEGER NOT NULL,
    file_modified  INTEGER NOT NULL,
    title          TEXT NOT NULL,
    author         TEXT,
    publisher      TEXT,
    published      TEXT,
    description    TEXT,
    language       TEXT,
    favorite       INTEGER NOT NULL DEFAULT 0 CHECK (favorite IN (0, 1)),
    -- 0 until the interface has read a PDF's details and drawn its cover.
    inspected      INTEGER NOT NULL DEFAULT 0 CHECK (inspected IN (0, 1)),
    added_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    last_opened_at TEXT,
    location       TEXT,
    progress       REAL NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 1)
) STRICT;

CREATE TABLE book_covers (
    book_id INTEGER PRIMARY KEY REFERENCES books (id) ON DELETE CASCADE,
    image   BLOB NOT NULL,
    version INTEGER NOT NULL DEFAULT 1
) STRICT;

CREATE TABLE collections (
    id   INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE CHECK (length(trim(name)) > 0)
) STRICT;

CREATE TABLE book_collections (
    book_id       INTEGER NOT NULL REFERENCES books (id) ON DELETE CASCADE,
    collection_id INTEGER NOT NULL REFERENCES collections (id) ON DELETE CASCADE,
    PRIMARY KEY (book_id, collection_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX book_collections_by_collection ON book_collections (collection_id);
