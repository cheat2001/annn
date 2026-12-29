//! Ollama's own protocol. Its OpenAI-like one cannot say how much the model should read,
//! and silently drops the start of anything longer than the default.

use serde_json::{Value, json};

use super::{
    Ending, OnText, Request, Role, Turn,
    http::{self, client, send},
    provider::Provider,
};
use crate::error::{AppError, Result};

const CONTEXT: u32 = 16_384;

pub async fn ask(provider: &Provider, request: &Request, on_text: OnText<'_>) -> Result<Ending> {
    let url = provider.base_url()?;
    if !provider.allowed {
        // A model can run elsewhere whatever it is called, so ask before sending.
        let show = client()
            .post(format!("{url}/api/show"))
            .json(&json!({ "model": provider.settings.model }));
        let details: Value = send(show).await?.json().await.map_err(http::failed)?;
        if let Some(host) = details["remote_host"]
            .as_str()
            .filter(|host| !host.is_empty())
        {
            return Err(AppError::NotAllowed(host.to_owned()));
        }
    }

    let mut messages = vec![json!({ "role": "system", "content": request.instructions })];
    messages.extend(request.flat_turns().iter().map(|Turn { role, text }| {
        let role = match role {
            Role::User => "user",
            Role::Assistant => "assistant",
        };
        json!({ "role": role, "content": text })
    }));
    let mut options = json!({
        "num_ctx": provider.settings.context_tokens.unwrap_or(CONTEXT),
    });
    if let Some(temperature) = provider.settings.temperature {
        options["temperature"] = temperature.into();
    }
    let body = json!({
        "model": provider.settings.model,
        "messages": messages,
        "options": options,
        "stream": true,
    });
    let response = send(client().post(format!("{url}/api/chat")).json(&body)).await?;
    let mut ending = None;
    http::lines(response, |line| {
        if line.is_empty() {
            return Ok(());
        }
        let event: Value =
            serde_json::from_str(line).map_err(|error| AppError::ai("aiFailed", error))?;
        if let Some(error) = event["error"].as_str() {
            return Err(AppError::ai("aiFailed", error));
        }
        if let Some(text) = event["message"]["content"]
            .as_str()
            .filter(|t| !t.is_empty())
        {
            on_text(text);
        }
        if event["done"] == true {
            ending = Some(match event["done_reason"].as_str() {
                Some("length") => Ending::Length,
                _ => Ending::Complete,
            });
        }
        Ok(())
    })
    .await?;
    ending.ok_or_else(|| AppError::ai("aiFailed", "the answer ended early"))
}

pub async fn models(provider: &Provider) -> Result<Vec<String>> {
    let url = format!("{}/api/tags", provider.base_url()?);
    let list: Value = send(client().get(url))
        .await?
        .json()
        .await
        .map_err(http::failed)?;
    Ok(list["models"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|model| Some(model["name"].as_str()?.to_owned()))
        .collect())
}
