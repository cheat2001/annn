//! The offline dictionary: English definitions, and Khmer in both directions.
//! `scripts/dictionary.mjs` builds the database and describes its tables.

use std::{
    path::PathBuf,
    sync::{Mutex, PoisonError},
};

use rusqlite::{Connection, OpenFlags, OptionalExtension};
use serde::Serialize;

use crate::error::Result;

pub struct Dictionary {
    path: PathBuf,
    conn: Mutex<Option<Connection>>,
}

#[derive(Debug, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    pub word: String,
    pub language: &'static str,
    pub romanization: String,
    pub ipa: String,
    pub groups: Vec<Group>,
    pub translations: Vec<Translation>,
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Group {
    pub part: String,
    pub senses: Vec<Sense>,
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Sense {
    pub definition: String,
    pub examples: Vec<String>,
    pub synonyms: Vec<String>,
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Translation {
    pub word: String,
    pub romanization: String,
}

/// More than this is a passage, not a word or a set phrase.
const LONGEST: usize = 60;
const MOST_SENSES: usize = 8;

impl Dictionary {
    pub fn new(path: PathBuf) -> Self {
        Self {
            path,
            conn: Mutex::new(None),
        }
    }

    /// Everything known about a word, best match first. Empty when it is not known.
    pub fn look_up(&self, text: &str) -> Result<Vec<Entry>> {
        let word = clean(text);
        if word.is_empty() || word.chars().count() > LONGEST {
            return Ok(Vec::new());
        }
        let mut guard = self.conn.lock().unwrap_or_else(PoisonError::into_inner);
        let conn = match &mut *guard {
            Some(conn) => conn,
            empty => {
                let flags = OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX;
                empty.insert(Connection::open_with_flags(&self.path, flags)?)
            }
        };
        if word.chars().any(is_khmer) {
            khmer(conn, &word)
        } else {
            english(conn, &word)
        }
    }
}

fn is_khmer(c: char) -> bool {
    ('\u{1780}'..='\u{17ff}').contains(&c)
}

/// The word itself, without the punctuation a selection often brings along.
fn clean(text: &str) -> String {
    // Khmer text marks where words end with zero width spaces.
    text.replace(['\u{200b}', '\u{ad}'], "")
        .replace('’', "'")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .trim_matches(|c: char| !c.is_alphanumeric() && !is_khmer(c))
        .trim_matches(['។', '៕', '៖'])
        .to_lowercase()
}

/// Words this could be a regular form of, following WordNet's own rules.
fn bases(word: &str) -> Vec<String> {
    const ENDINGS: &[(&str, &str)] = &[
        ("'s", ""),
        ("s'", "s"),
        ("ies", "y"),
        ("ied", "y"),
        ("ier", "y"),
        ("iest", "y"),
        ("ves", "f"),
        ("es", ""),
        ("es", "e"),
        ("s", ""),
        ("ed", ""),
        ("ed", "e"),
        ("ing", ""),
        ("ing", "e"),
        ("er", ""),
        ("er", "e"),
        ("est", ""),
        ("est", "e"),
    ];
    let mut found = Vec::new();
    for (ending, replacement) in ENDINGS {
        let Some(stem) = word.strip_suffix(ending).filter(|stem| stem.len() > 1) else {
            continue;
        };
        found.push(format!("{stem}{replacement}"));
        // "stopped" is a form of "stop".
        let mut letters = stem.chars().rev();
        if let (Some(a), Some(b)) = (letters.next(), letters.next())
            && a == b
            && a.is_ascii_alphabetic()
        {
            found.push(stem[..stem.len() - a.len_utf8()].to_owned());
        }
    }
    found
}

fn english(conn: &Connection, word: &str) -> Result<Vec<Entry>> {
    let mut keys = vec![word.to_owned()];
    let irregular = conn
        .prepare_cached("SELECT key FROM forms WHERE form = ?1")?
        .query_map([word], |row| row.get(0))?
        .collect::<rusqlite::Result<Vec<String>>>()?;
    keys.extend(irregular);
    let mut entries = Vec::new();
    for key in &keys {
        entries.extend(english_entries(conn, key)?);
    }
    // "Runs" is only a form of "run", while "building" is a word of its own as well.
    let known = !entries.is_empty();
    for base in bases(word) {
        if keys.contains(&base) {
            continue;
        }
        let found = english_entries(conn, &base)?;
        if !found.is_empty() {
            entries.extend(found);
            keys.push(base);
            break;
        }
    }
    // A capitalised name that is only spelled like the word says little about it.
    if known {
        entries.truncate(4);
    }
    Ok(entries)
}

type EnglishRow = (String, String, Vec<(String, Vec<i64>)>);

fn english_entries(conn: &Connection, key: &str) -> Result<Vec<Entry>> {
    let data: Option<String> = conn
        .prepare_cached("SELECT data FROM english WHERE key = ?1")?
        .query_row([key], |row| row.get(0))
        .optional()?;
    let Some(data) = data else {
        return Ok(Vec::new());
    };
    let rows: Vec<EnglishRow> = serde_json::from_str(&data)?;
    let mut translations = translations(conn, key)?;
    let mut entries = Vec::new();
    for (word, ipa, parts) in rows {
        let mut groups = Vec::new();
        for (part, synsets) in parts {
            let senses = synsets
                .iter()
                .take(MOST_SENSES)
                .map(|id| sense(conn, *id, &word))
                .collect::<Result<_>>()?;
            groups.push(Group { part, senses });
        }
        entries.push(Entry {
            language: "en",
            romanization: String::new(),
            ipa,
            groups,
            // Shown once, with the word as it is usually written.
            translations: std::mem::take(&mut translations),
            word,
        });
    }
    entries.sort_by_key(|entry| entry.word != key);
    Ok(entries)
}

fn sense(conn: &Connection, id: i64, word: &str) -> Result<Sense> {
    Ok(conn
        .prepare_cached("SELECT definition, examples, members FROM synsets WHERE id = ?1")?
        .query_row([id], |row| {
            let lines = |text: String| -> Vec<String> { text.lines().map(Into::into).collect() };
            Ok(Sense {
                definition: row.get(0)?,
                examples: lines(row.get(1)?),
                synonyms: lines(row.get(2)?)
                    .into_iter()
                    .filter(|other| other != word)
                    .collect(),
            })
        })?)
}

fn translations(conn: &Connection, key: &str) -> Result<Vec<Translation>> {
    let data: Option<String> = conn
        .prepare_cached("SELECT data FROM translations WHERE key = ?1")?
        .query_row([key], |row| row.get(0))
        .optional()?;
    let rows: Vec<(String, String, String)> =
        data.map_or(Ok(Vec::new()), |data| serde_json::from_str(&data))?;
    Ok(rows
        .into_iter()
        .map(|(word, romanization, _part)| Translation { word, romanization })
        .collect())
}

/// Khmer is written without spaces, so a selection can hold several words. When the
/// whole is not known, reads it as the longest words it begins with, one by one.
fn khmer(conn: &Connection, text: &str) -> Result<Vec<Entry>> {
    if let Some(entry) = khmer_entry(conn, text)? {
        return Ok(vec![entry]);
    }
    let mut entries = Vec::new();
    let mut rest = text;
    while !rest.is_empty() && entries.len() < 6 {
        let mut ends: Vec<usize> = rest.char_indices().map(|(at, _)| at).skip(1).collect();
        ends.push(rest.len());
        let mut step = ends[0];
        // A single letter is a word only by accident.
        for end in ends.into_iter().skip(1).rev() {
            if let Some(entry) = khmer_entry(conn, &rest[..end])? {
                entries.push(entry);
                step = end;
                break;
            }
        }
        rest = &rest[step..];
    }
    Ok(entries)
}

type KhmerRow = (String, String, Vec<(String, Vec<Vec<serde_json::Value>>)>);

fn khmer_entry(conn: &Connection, word: &str) -> Result<Option<Entry>> {
    let data: Option<String> = conn
        .prepare_cached("SELECT data FROM khmer WHERE word = ?1")?
        .query_row([word], |row| row.get(0))
        .optional()?;
    let Some(data) = data else {
        return Ok(None);
    };
    let (romanization, ipa, parts): KhmerRow = serde_json::from_str(&data)?;
    let groups = parts
        .into_iter()
        .map(|(part, senses)| Group {
            part,
            senses: senses
                .iter()
                .filter_map(|sense| sense.first()?.as_str())
                .map(|gloss| Sense {
                    definition: gloss.to_owned(),
                    examples: Vec::new(),
                    synonyms: Vec::new(),
                })
                .collect(),
        })
        .collect();
    Ok(Some(Entry {
        word: word.to_owned(),
        language: "km",
        romanization,
        ipa,
        groups,
        translations: Vec::new(),
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn words(text: &str) -> Vec<String> {
        let path = concat!(env!("CARGO_MANIFEST_DIR"), "/resources/dictionary.db");
        Dictionary::new(path.into())
            .look_up(text)
            .unwrap()
            .into_iter()
            .map(|entry| entry.word)
            .collect()
    }

    fn look_up(text: &str) -> Vec<Entry> {
        let path = concat!(env!("CARGO_MANIFEST_DIR"), "/resources/dictionary.db");
        Dictionary::new(path.into()).look_up(text).unwrap()
    }

    #[test]
    fn defines_english_words_in_any_form() {
        let lamp = &look_up("“Lamp,”")[0];
        assert_eq!(lamp.groups[0].part, "noun");
        assert!(lamp.groups[0].senses[0].definition.contains("illumination"));
        assert!(!lamp.ipa.is_empty());
        assert!(lamp.translations.iter().any(|t| t.word == "ចង្កៀង"));

        assert_eq!(words("lamps"), ["lamp"]);
        assert!(words("stopped").contains(&"stop".into()));
        assert!(words("carried").contains(&"carry".into()));
        assert!(words("mice").contains(&"mouse".into()));
        assert!(words("left").contains(&"leave".into()));
        assert!(words("running").contains(&"run".into()));
        assert!(words("zzyzx").is_empty());
        assert!(words(&"word ".repeat(40)).is_empty());
    }

    #[test]
    fn defines_khmer_words_and_reads_several_at_once() {
        let read = &look_up("អាន")[0];
        assert_eq!((read.language, read.romanization.as_str()), ("km", "ʼan"));
        assert!(read.groups[0].senses[0].definition.contains("read"));
        // "read a book", written as Khmer writes it.
        assert_eq!(words("អានសៀវភៅ"), ["អាន", "សៀវភៅ"]);
    }
}
