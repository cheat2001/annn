//! Claude, through Anthropic's own library.

use anthropic::{
    ApiErrorKind, CallError, Client, StreamError,
    types::beta::messages::{
        BetaCacheControl, BetaContentBlockParam, BetaEffortLevel, BetaFallbacksParam,
        BetaMessageParam, BetaOutputConfig, BetaStopReason, BetaTextBlockParam,
        MessageCreateParams,
    },
    types::models::ModelListParams,
};

use super::{Ending, OnText, Request, Role, http, provider::Provider};
use crate::error::{AppError, Result};

/// Room for thinking as well as the answer.
const MAX_TOKENS: i64 = 16_000;

/// Models whose safety checks can decline a request that another Claude model may answer.
/// Others reject the setting.
const CAN_FALL_BACK: &[&str] = &[
    "claude-fable-5-1",
    "claude-fable-5-2",
    "claude-opus-5",
    "claude-sonnet-5-5",
    "claude-sonnet-5-6",
];

pub(super) fn client(base_url: &str, key: Option<&str>) -> Result<Client> {
    let key = key.ok_or_else(|| AppError::ai("aiKey", "no key is saved"))?;
    Client::builder()
        .api_key(key)
        .base_url(base_url)
        .connect_timeout(http::CONNECT)
        .read_timeout(http::SILENCE)
        .max_redirects(0)
        .build()
        .map_err(|error| AppError::ai("aiFailed", error))
}

fn call_failed(error: CallError) -> AppError {
    let kind = match &error {
        CallError::Api(error) => match error.kind() {
            ApiErrorKind::Overloaded => "aiBusy",
            _ => http::kind_of(error.status().as_u16()),
        },
        CallError::Timeout(_) => "aiTimeout",
        CallError::Connection(_) => "aiOffline",
        _ => "aiFailed",
    };
    AppError::ai(kind, error)
}

fn stream_failed(error: StreamError) -> AppError {
    let kind = match &error {
        StreamError::Timeout(_) => "aiTimeout",
        StreamError::Connection(_) => "aiOffline",
        StreamError::Event(event) if event.kind() == ApiErrorKind::Overloaded => "aiBusy",
        _ => "aiFailed",
    };
    AppError::ai(kind, error)
}

fn messages(request: &Request) -> Vec<BetaMessageParam> {
    let turns = request.turns.iter().enumerate();
    turns
        .map(|(index, turn)| match turn.role {
            Role::Assistant => BetaMessageParam::assistant(turn.text.as_str()),
            Role::User if index == 0 && !request.context.is_empty() => {
                // The next question about the same pages then costs far less.
                let book = BetaTextBlockParam::new(request.context.as_str())
                    .cache_control(BetaCacheControl::ephemeral());
                BetaMessageParam::user([
                    BetaContentBlockParam::from(book),
                    BetaContentBlockParam::text(turn.text.as_str()),
                ])
            }
            Role::User => BetaMessageParam::user(turn.text.as_str()),
        })
        .collect()
}

pub async fn ask(
    provider: &Provider,
    key: Option<&str>,
    request: &Request,
    on_text: OnText<'_>,
) -> Result<Ending> {
    let client = client(&provider.base_url()?, key)?;
    stream(client, provider, request, on_text).await
}

pub(super) async fn stream(
    client: Client,
    provider: &Provider,
    request: &Request,
    on_text: OnText<'_>,
) -> Result<Ending> {
    let model = provider.settings.model.as_str();
    let mut params = MessageCreateParams::new(model, messages(request), MAX_TOKENS)
        .system(request.instructions.as_str());
    let effort = match provider.settings.effort.as_str() {
        "low" => Some(BetaEffortLevel::Low),
        "medium" => Some(BetaEffortLevel::Medium),
        "high" => Some(BetaEffortLevel::High),
        _ => None,
    };
    if let Some(effort) = effort {
        params = params.output_config(BetaOutputConfig::new().effort(effort));
    }
    if CAN_FALL_BACK.iter().any(|name| model.starts_with(name)) {
        params = params
            .add_beta("server-side-fallback-2026-07-01")
            .fallbacks(BetaFallbacksParam::Default);
    }

    let mut stream = client
        .beta()
        .messages()
        .create_stream(params)
        .accumulate()
        .await
        .map_err(call_failed)?;
    while let Some(event) = stream.try_next().await.map_err(stream_failed)? {
        if let Some(text) = event.text_delta() {
            on_text(text);
        }
    }
    let message = stream.final_message().await.map_err(stream_failed)?;
    Ok(match message.stop_reason {
        Some(BetaStopReason::Refusal) => Ending::Refused,
        Some(BetaStopReason::MaxTokens) => Ending::Length,
        _ => Ending::Complete,
    })
}

pub async fn models(provider: &Provider, key: Option<&str>) -> Result<Vec<String>> {
    let mut pages = client(&provider.base_url()?, key)?
        .models()
        .list(ModelListParams::new())
        .auto_pager();
    let mut models = Vec::new();
    while let Some(model) = pages.try_next().await.map_err(call_failed)? {
        models.push(model.id.to_string());
    }
    Ok(models)
}
