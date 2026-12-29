CREATE TABLE words (
    id          INTEGER PRIMARY KEY,
    word        TEXT NOT NULL CHECK (length(trim(word)) > 0),
    definition  TEXT NOT NULL DEFAULT '',
    -- The sentence it was met in.
    example     TEXT NOT NULL DEFAULT '',
    -- Words outlive the book they came from, so its title is kept as well.
    book_id     INTEGER REFERENCES books (id) ON DELETE SET NULL,
    book_title  TEXT NOT NULL DEFAULT '',
    chapter     TEXT NOT NULL DEFAULT '',
    location    TEXT NOT NULL DEFAULT '',
    note        TEXT NOT NULL DEFAULT '',
    -- 'known' words are kept but no longer reviewed.
    status      TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'learning', 'known')),
    -- The spaced repetition schedule, as ts-fsrs keeps it. Empty before the first review.
    card        TEXT NOT NULL DEFAULT '',
    due         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;
CREATE UNIQUE INDEX words_once ON words (word COLLATE NOCASE);
