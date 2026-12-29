//! OpenAI's chat protocol, which many other services and local servers speak too.

use serde_json::{Value, json};

use super::{
    Ending, OnText, Request, Role,
    http::{self, client, send},
    provider::{Kind, Provider},
};
use crate::error::{AppError, Result};

fn with_key(request: reqwest::RequestBuilder, key: Option<&str>) -> reqwest::RequestBuilder {
    match key {
        Some(key) => request.bearer_auth(key),
        None => request,
    }
}

pub async fn ask(
    provider: &Provider,
    key: Option<&str>,
    request: &Request,
    on_text: OnText<'_>,
) -> Result<Ending> {
    let mut messages = vec![json!({ "role": "system", "content": request.instructions })];
    messages.extend(request.flat_turns().iter().map(|turn| {
        let role = match turn.role {
            Role::User => "user",
            Role::Assistant => "assistant",
        };
        json!({ "role": role, "content": turn.text })
    }));
    let mut body = json!({
        "model": provider.settings.model,
        "messages": messages,
        "stream": true,
    });
    if let Some(temperature) = provider.settings.temperature {
        body["temperature"] = temperature.into();
    }
    if provider.kind == Kind::Openai {
        // Without this, OpenAI may keep the conversation in its dashboard.
        body["store"] = false.into();
    }

    let url = format!("{}/chat/completions", provider.base_url()?);
    let response = send(with_key(client().post(url).json(&body), key)).await?;
    let mut ending = None;
    http::lines(response, |line| {
        let Some(data) = line.strip_prefix("data:").map(str::trim) else {
            return Ok(());
        };
        if data == "[DONE]" {
            ending.get_or_insert(Ending::Complete);
            return Ok(());
        }
        let event: Value =
            serde_json::from_str(data).map_err(|error| AppError::ai("aiFailed", error))?;
        if let Some(error) = event.get("error").filter(|error| !error.is_null()) {
            let message = error["message"].as_str().unwrap_or("unknown error");
            return Err(AppError::ai("aiFailed", message));
        }
        let choice = &event["choices"][0];
        if let Some(text) = choice["delta"]["content"].as_str() {
            on_text(text);
        }
        if let Some(refusal) = choice["delta"]["refusal"].as_str() {
            on_text(refusal);
            ending = Some(Ending::Refused);
        }
        match choice["finish_reason"].as_str() {
            Some("length") => ending = Some(Ending::Length),
            Some("content_filter") => ending = Some(Ending::Refused),
            Some(_) => {
                ending.get_or_insert(Ending::Complete);
            }
            None => {}
        }
        Ok(())
    })
    .await?;
    // A connection that closes early looks like an end, but is not one.
    ending.ok_or_else(|| AppError::ai("aiFailed", "the answer ended early"))
}

pub async fn models(provider: &Provider, key: Option<&str>) -> Result<Vec<String>> {
    let url = format!("{}/models", provider.base_url()?);
    let response = send(with_key(client().get(url), key)).await?;
    let list: Value = response.json().await.map_err(http::failed)?;
    let mut models: Vec<(i64, String)> = list["data"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|model| {
            let id = model["id"].as_str()?.to_owned();
            Some((model["created"].as_i64().unwrap_or_default(), id))
        })
        .filter(|(_, id)| provider.kind != Kind::Openai || can_chat(id))
        .collect();
    // Newest first, then by name.
    models.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.cmp(&b.1)));
    Ok(models.into_iter().map(|(_, id)| id).collect())
}

/// OpenAI lists models for pictures, sound and search alongside those that write.
fn can_chat(id: &str) -> bool {
    const OTHER: &[&str] = &[
        "audio",
        "codex",
        "embedding",
        "image",
        "instruct",
        "moderation",
        "realtime",
        "search",
        "transcribe",
        "tts",
    ];
    let writes = id.starts_with("gpt-")
        || id.starts_with("chatgpt-")
        || (id.starts_with('o') && id[1..].starts_with(|c: char| c.is_ascii_digit()));
    writes && !OTHER.iter().any(|other| id.contains(other))
}
