CREATE TABLE providers (
    -- Never used twice: settings and stored keys refer to it.
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    kind        TEXT NOT NULL,
    name        TEXT NOT NULL CHECK (length(trim(name)) > 0),
    -- JSON. Never holds a key: those are in the operating system's credential store.
    settings    TEXT NOT NULL DEFAULT '{}',
    -- The address the stored key is for. Empty when there is no key.
    key_origin  TEXT NOT NULL DEFAULT '',
    -- Whether the reader agreed to send text from their books there.
    allowed     INTEGER NOT NULL DEFAULT 0,
    created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

-- Only filled when the reader chooses to keep conversations.
CREATE TABLE conversations (
    id          INTEGER PRIMARY KEY,
    book_id     INTEGER NOT NULL REFERENCES books (id) ON DELETE CASCADE,
    title       TEXT NOT NULL,
    turns       TEXT NOT NULL,
    updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;
CREATE INDEX conversations_by_book ON conversations (book_id, updated_at);
