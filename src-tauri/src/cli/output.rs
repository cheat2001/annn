//! Reading what each tool prints.

use serde_json::Value;

use super::process::Done;
use crate::{
    ai::{Ending, OnText},
    error::{AppError, Result},
};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Format {
    Claude,
    Codex,
    Gemini,
    Aider,
    Plain,
}

pub struct Output<'a> {
    format: Format,
    on_text: OnText<'a>,
    line: Vec<u8>,
    /// Whether any of the answer has arrived.
    begun: bool,
    /// Aider introduces itself first. Kept in case that is all it says.
    preface: Option<String>,
    ending: Ending,
    /// The tool said that it finished properly.
    finished: bool,
    error: Option<String>,
}

impl<'a> Output<'a> {
    pub fn new(format: Format, on_text: OnText<'a>) -> Self {
        Self {
            format,
            on_text,
            line: Vec::new(),
            begun: false,
            preface: (format == Format::Aider).then(String::new),
            ending: Ending::Complete,
            finished: false,
            error: None,
        }
    }

    /// Takes output as it comes. Lines are split as bytes, because a piece can end in
    /// the middle of a Khmer letter.
    pub fn feed(&mut self, piece: &[u8]) {
        self.line.extend_from_slice(piece);
        while let Some(end) = self.line.iter().position(|&byte| byte == b'\n') {
            let rest = self.line.split_off(end + 1);
            let line = std::mem::replace(&mut self.line, rest);
            self.take(&String::from_utf8_lossy(&line));
        }
    }

    pub fn finish(mut self, done: &Done) -> Result<Ending> {
        let rest = std::mem::take(&mut self.line);
        if !rest.is_empty() {
            self.take(&String::from_utf8_lossy(&rest));
        }
        let failed = |message: String| Err(AppError::ai("toolFailed", message));
        match self.error {
            Some(error) if !self.finished => return failed(error),
            _ if !done.success => return failed(done.complaint()),
            _ => {}
        }
        if self.begun || self.ending != Ending::Complete {
            return Ok(self.ending);
        }
        match self.preface {
            Some(text) if !text.trim().is_empty() => failed(text.trim().to_owned()),
            _ => failed("it gave no answer".into()),
        }
    }

    fn say(&mut self, text: &str) {
        if !text.is_empty() {
            self.begun = true;
            (self.on_text)(text);
        }
    }

    fn take(&mut self, line: &str) {
        match self.format {
            Format::Plain => {
                let line = plain(line);
                if self.begun || !line.trim().is_empty() {
                    self.say(&line);
                }
            }
            Format::Aider => self.take_aider(&plain(line)),
            // Anything else on the way, such as a warning, is not part of the answer.
            _ => {
                if let Ok(event) = serde_json::from_str::<Value>(line) {
                    match self.format {
                        Format::Claude => self.take_claude(&event),
                        Format::Codex => self.take_codex(&event),
                        _ => self.take_gemini(&event),
                    }
                }
            }
        }
    }

    fn take_claude(&mut self, event: &Value) {
        match event["type"].as_str() {
            Some("stream_event") => {
                let delta = &event["event"]["delta"];
                if delta["type"] == "text_delta" {
                    self.say(delta["text"].as_str().unwrap_or_default());
                }
            }
            Some("result") => {
                if event["is_error"] == true {
                    self.error = Some(first_text(&[
                        &event["result"],
                        &event["errors"][0],
                        &event["subtype"],
                    ]));
                    return;
                }
                self.finished = true;
                self.ending = match event["stop_reason"].as_str() {
                    Some("max_tokens") => Ending::Length,
                    Some("refusal") => Ending::Refused,
                    _ => Ending::Complete,
                };
            }
            _ => {}
        }
    }

    fn take_codex(&mut self, event: &Value) {
        match event["type"].as_str() {
            Some("item.completed") if event["item"]["type"] == "agent_message" => {
                if self.begun {
                    self.say("\n\n");
                }
                self.say(event["item"]["text"].as_str().unwrap_or_default());
            }
            Some("turn.completed") => self.finished = true,
            Some("turn.failed") => {
                self.error = Some(first_text(&[&event["error"]["message"]]));
            }
            // Also printed when it is only trying again.
            Some("error") => self.error = Some(first_text(&[&event["message"]])),
            _ => {}
        }
    }

    fn take_gemini(&mut self, event: &Value) {
        match event["type"].as_str() {
            Some("message") if event["role"] == "assistant" => {
                self.say(event["content"].as_str().unwrap_or_default());
            }
            Some("result") if event["status"] == "error" => {
                self.error = Some(first_text(&[&event["error"]["message"]]));
            }
            Some("result") => self.finished = true,
            _ => {}
        }
    }

    fn take_aider(&mut self, line: &str) {
        if let Some(preface) = &mut self.preface {
            preface.push_str(line);
            if line.starts_with("Repo-map:") {
                self.preface = None;
            }
        } else if line.starts_with("litellm.") {
            // Aider reports a failed request as if it were an answer.
            self.error = Some(line.trim().to_owned());
        } else if !line.starts_with("Tokens: ") && (self.begun || !line.trim().is_empty()) {
            self.say(line);
        }
    }
}

fn first_text(places: &[&Value]) -> String {
    places
        .iter()
        .find_map(|value| value.as_str().filter(|text| !text.is_empty()))
        .unwrap_or("it did not say why")
        .to_owned()
}

/// Text without the codes that color and move things in a terminal.
pub fn plain(text: &str) -> String {
    let mut clean = String::with_capacity(text.len());
    let mut chars = text.chars().peekable();
    while let Some(char) = chars.next() {
        match char {
            '\u{1b}' => match chars.next() {
                Some('[') => {
                    // Ends with a letter or one of a few signs.
                    for code in chars.by_ref() {
                        if matches!(code, '@'..='~') {
                            break;
                        }
                    }
                }
                Some(']') => {
                    while let Some(code) = chars.next() {
                        if code == '\u{7}'
                            || (code == '\u{1b}' && chars.next_if_eq(&'\\').is_some())
                        {
                            break;
                        }
                    }
                }
                _ => {}
            },
            '\n' | '\t' => clean.push(char),
            _ if char.is_control() => {}
            _ => clean.push(char),
        }
    }
    clean
}
