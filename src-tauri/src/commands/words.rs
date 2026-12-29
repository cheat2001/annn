use tauri::State;

use crate::{
    database::{
        Database,
        words::{self, NewWord, Word, WordPatch},
    },
    dictionary::{Dictionary, Entry},
    error::Result,
};

type Db<'a> = State<'a, Database>;

#[tauri::command(async)]
pub fn look_up(dictionary: State<'_, Dictionary>, text: String) -> Result<Vec<Entry>> {
    dictionary.look_up(&text)
}

#[tauri::command(async)]
pub fn list_words(database: Db<'_>) -> Result<Vec<Word>> {
    database.with(|conn| words::list(conn))
}

#[tauri::command(async)]
pub fn find_word(database: Db<'_>, word: String) -> Result<Option<Word>> {
    database.with(|conn| words::find(conn, &word))
}

#[tauri::command(async)]
pub fn add_word(database: Db<'_>, book_id: Option<i64>, word: NewWord) -> Result<Word> {
    database.with(|conn| words::add(conn, book_id, &word).map(|(word, _)| word))
}

#[tauri::command(async)]
pub fn update_word(database: Db<'_>, id: i64, patch: WordPatch) -> Result<Word> {
    database.with(|conn| words::update(conn, id, &patch))
}

#[tauri::command(async)]
pub fn remove_word(database: Db<'_>, id: i64) -> Result<()> {
    database.with(|conn| words::remove(conn, id))
}
