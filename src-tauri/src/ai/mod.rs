//! Asking an AI about a book. Each kind of provider turns the same request into its own
//! protocol. None of them is given tools: an answer is only ever text to show.

mod claude;
mod http;
pub mod keys;
mod ollama;
mod openai;
pub mod provider;

use std::{
    collections::HashMap,
    sync::{Arc, Mutex, PoisonError},
};

use serde::{Deserialize, Serialize};
use tokio::sync::Notify;

use crate::error::{AppError, Result};
use provider::{Kind, Provider};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Role {
    User,
    Assistant,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Turn {
    pub role: Role,
    pub text: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Request {
    /// How to behave. Written by ANNN.
    pub instructions: String,
    /// The part of the book the reader chose to share. Written by anyone.
    pub context: String,
    /// The conversation, starting and ending with the reader.
    pub turns: Vec<Turn>,
}

impl Request {
    /// The turns with the book's text put before the first one, for providers that take
    /// a single text for each turn.
    fn flat_turns(&self) -> Vec<Turn> {
        let mut turns = self.turns.clone();
        if let Some(first) = turns.first_mut().filter(|_| !self.context.is_empty()) {
            first.text = format!("{}\n\n{}", self.context, first.text);
        }
        turns
    }
}

/// How an answer ended.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Ending {
    Complete,
    /// The provider's limit on length cut it off.
    Length,
    /// The provider declined to answer.
    Refused,
    /// The reader stopped it.
    Stopped,
}

pub type OnText<'a> = &'a (dyn Fn(&str) + Send + Sync);

pub async fn ask(
    provider: &Provider,
    key: Option<&str>,
    request: &Request,
    on_text: OnText<'_>,
) -> Result<Ending> {
    if provider.kind == Kind::Tool {
        return crate::cli::ask(&provider.settings, request, on_text).await;
    }
    if provider.settings.model.is_empty() {
        return Err(AppError::ai("aiModel", "no model is chosen"));
    }
    match provider.kind {
        Kind::Anthropic => claude::ask(provider, key, request, on_text).await,
        Kind::Openai | Kind::Compatible => openai::ask(provider, key, request, on_text).await,
        Kind::Ollama => ollama::ask(provider, request, on_text).await,
        Kind::Tool => unreachable!("asked above, because its model is optional"),
    }
}

/// The models a provider offers. Also shows that its address and key work, without
/// sending anything from a book.
pub async fn models(provider: &Provider, key: Option<&str>) -> Result<Vec<String>> {
    match provider.kind {
        Kind::Anthropic => claude::models(provider, key).await,
        Kind::Openai | Kind::Compatible => openai::models(provider, key).await,
        Kind::Ollama => ollama::models(provider).await,
        // None of the tools has a documented way to list them.
        Kind::Tool => Ok(Vec::new()),
    }
}

/// Answers being written, so that they can be stopped.
#[derive(Default)]
pub struct Running(Mutex<HashMap<u32, Arc<Notify>>>);

impl Running {
    fn table(&self) -> std::sync::MutexGuard<'_, HashMap<u32, Arc<Notify>>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Runs `work` until it ends or `stop` is called with the same id. Dropping the
    /// work closes its connection or ends its process.
    pub async fn run(&self, id: u32, work: impl Future<Output = Result<Ending>>) -> Result<Ending> {
        let stop = self.table().entry(id).or_default().clone();
        let result = tokio::select! {
            // Looked at first, so that nothing is sent once the reader has said stop.
            biased;
            () = stop.notified() => Ok(Ending::Stopped),
            result = work => result,
        };
        self.table().remove(&id);
        result
    }

    /// Also stops an answer that is about to start, because the two requests can arrive in
    /// either order.
    pub fn stop(&self, id: u32) {
        self.table().entry(id).or_default().notify_one();
    }
}

#[cfg(test)]
mod tests;
