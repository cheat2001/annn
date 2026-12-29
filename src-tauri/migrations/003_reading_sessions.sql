CREATE TABLE reading_sessions (
    id         INTEGER PRIMARY KEY,
    -- History outlives the book, so the title is kept as well.
    book_id    INTEGER REFERENCES books (id) ON DELETE SET NULL,
    title      TEXT NOT NULL,
    started_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    -- The reader's own calendar day, which UTC would sometimes get wrong.
    day        TEXT NOT NULL CHECK (day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
    seconds    INTEGER NOT NULL DEFAULT 0 CHECK (seconds >= 0)
) STRICT;
CREATE INDEX reading_sessions_by_day ON reading_sessions (day);
