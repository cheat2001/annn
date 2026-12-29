//! What the providers without an official Rust library share.

use std::{sync::OnceLock, time::Duration};

use reqwest::{Client, RequestBuilder, Response, StatusCode, redirect::Policy};

use crate::error::{AppError, Result};

pub const CONNECT: Duration = Duration::from_secs(15);
/// The longest silence. A local model may need minutes to load before its first word.
pub const SILENCE: Duration = Duration::from_secs(300);

pub fn client() -> &'static Client {
    static CLIENT: OnceLock<Client> = OnceLock::new();
    CLIENT.get_or_init(|| {
        Client::builder()
            .connect_timeout(CONNECT)
            .read_timeout(SILENCE)
            // The reader agreed to one address, not to wherever it points next.
            .redirect(Policy::none())
            .build()
            .expect("the HTTP client has valid settings")
    })
}

pub fn failed(error: reqwest::Error) -> AppError {
    let kind = if error.is_timeout() {
        "aiTimeout"
    } else if error.is_connect() {
        "aiOffline"
    } else {
        "aiFailed"
    };
    // The full chain: the outer message only says that a request failed.
    let mut message = error.to_string();
    let mut source = std::error::Error::source(&error);
    while let Some(inner) = source {
        message = format!("{message}: {inner}");
        source = inner.source();
    }
    AppError::ai(kind, message)
}

pub fn kind_of(status: u16) -> &'static str {
    match status {
        401 | 403 => "aiKey",
        402 | 429 => "aiLimit",
        404 => "aiModel",
        413 => "aiTooLong",
        408 | 504 => "aiTimeout",
        500..=599 => "aiBusy",
        _ => "aiFailed",
    }
}

/// Sends a request and explains any answer but success with the provider's own words.
pub async fn send(request: RequestBuilder) -> Result<Response> {
    let response = request.send().await.map_err(failed)?;
    let status = response.status();
    if status.is_success() {
        return Ok(response);
    }
    let body = response.text().await.unwrap_or_default();
    Err(refusal(status, &body))
}

fn refusal(status: StatusCode, body: &str) -> AppError {
    let json: serde_json::Value = serde_json::from_str(body).unwrap_or_default();
    let error = &json["error"];
    let code = error["code"].as_str().unwrap_or_default();
    let message = error["message"].as_str().or(error.as_str()).unwrap_or(body);
    let kind = match code {
        "context_length_exceeded" => "aiTooLong",
        _ => kind_of(status.as_u16()),
    };
    let message: String = message.chars().take(500).collect();
    AppError::ai(kind, format!("{status}: {message}"))
}

/// Calls `on_line` with each complete line of a response as it arrives. Lines are cut
/// from bytes, since a piece can end in the middle of a Khmer letter.
pub async fn lines(
    mut response: Response,
    mut on_line: impl FnMut(&str) -> Result<()>,
) -> Result<()> {
    let mut buffer: Vec<u8> = Vec::new();
    while let Some(piece) = response.chunk().await.map_err(failed)? {
        buffer.extend_from_slice(&piece);
        let mut from = 0;
        while let Some(length) = buffer[from..].iter().position(|byte| *byte == b'\n') {
            on_line(String::from_utf8_lossy(&buffer[from..from + length]).trim())?;
            from += length + 1;
        }
        buffer.drain(..from);
    }
    on_line(String::from_utf8_lossy(&buffer).trim())
}
