CREATE TABLE annotations (
    id          INTEGER PRIMARY KEY,
    book_id     INTEGER NOT NULL REFERENCES books (id) ON DELETE CASCADE,
    kind        TEXT NOT NULL CHECK (kind IN ('highlight', 'bookmark')),
    color       TEXT NOT NULL DEFAULT 'amber',
    location    TEXT NOT NULL,
    -- The marked words and their neighbours, to check the location against.
    text        TEXT NOT NULL,
    before      TEXT NOT NULL DEFAULT '',
    after       TEXT NOT NULL DEFAULT '',
    chapter     TEXT NOT NULL DEFAULT '',
    progress    REAL NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 1),
    note        TEXT NOT NULL DEFAULT '',
    -- 'unchecked' after the file changed, 'lost' when the words could not be found.
    state       TEXT NOT NULL DEFAULT 'ok' CHECK (state IN ('ok', 'unchecked', 'lost')),
    created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE (book_id, kind, location)
) STRICT;
CREATE INDEX annotations_by_book ON annotations (book_id, progress);
