//! Each provider's protocol, against a small server that records what it is sent.

use std::sync::{Arc, Mutex};

use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::TcpListener,
};

use super::{provider::Settings, *};

/// Answers every request in turn with the next reply, sent in pieces of `size` bytes.
async fn serve(replies: Vec<(u16, String)>, size: usize) -> (String, Arc<Mutex<Vec<String>>>) {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}", listener.local_addr().unwrap());
    let seen = Arc::new(Mutex::new(Vec::new()));
    let log = seen.clone();
    tokio::spawn(async move {
        for (status, body) in replies {
            let (mut socket, _) = listener.accept().await.unwrap();
            let mut request = Vec::new();
            let mut piece = [0; 4096];
            loop {
                let read = socket.read(&mut piece).await.unwrap();
                request.extend_from_slice(&piece[..read]);
                let text = String::from_utf8_lossy(&request).to_lowercase();
                let Some(head) = text.find("\r\n\r\n") else {
                    continue;
                };
                let length = text
                    .split("content-length: ")
                    .nth(1)
                    .and_then(|rest| rest.lines().next()?.parse().ok())
                    .unwrap_or(0);
                if read == 0 || request.len() >= head + 4 + length {
                    break;
                }
            }
            log.lock()
                .unwrap()
                .push(String::from_utf8(request).unwrap());
            let kind = if body.starts_with("event:") || body.starts_with("data:") {
                "text/event-stream"
            } else {
                "application/json"
            };
            let head =
                format!("HTTP/1.1 {status} X\r\ncontent-type: {kind}\r\nconnection: close\r\n\r\n");
            socket.write_all(head.as_bytes()).await.unwrap();
            for piece in body.as_bytes().chunks(size) {
                if socket.write_all(piece).await.is_err() {
                    break;
                }
                socket.flush().await.unwrap();
                tokio::task::yield_now().await;
            }
        }
    });
    (url, seen)
}

fn provider(kind: Kind, base_url: String) -> Provider {
    Provider {
        id: 1,
        kind,
        name: "Test".into(),
        settings: Settings {
            base_url,
            model: "test-model".into(),
            ..Default::default()
        },
        key_origin: String::new(),
        allowed: true,
    }
}

fn request() -> Request {
    let turn = |role, text: &str| Turn {
        role,
        text: text.into(),
    };
    Request {
        instructions: "Be brief.".into(),
        context: "<book>The lamp was lit.</book>".into(),
        turns: vec![
            turn(Role::User, "Who lit it?"),
            turn(Role::Assistant, "It does not say."),
            turn(Role::User, "And why?"),
        ],
    }
}

async fn collect(provider: &Provider) -> (Result<Ending>, String) {
    let text = Mutex::new(String::new());
    let add = |piece: &str| text.lock().unwrap().push_str(piece);
    let result = ask(provider, Some("test-key"), &request(), &add).await;
    let text = text.lock().unwrap().clone();
    (result, text)
}

fn body(request: &str) -> serde_json::Value {
    serde_json::from_str(request.split_once("\r\n\r\n").unwrap().1).unwrap()
}

fn kind(result: Result<Ending>) -> String {
    serde_json::to_value(result.unwrap_err()).unwrap()["kind"]
        .as_str()
        .unwrap()
        .into()
}

const CHAT: &str = "data: {\"choices\":[{\"delta\":{\"content\":\"សៀវ\"}}]}\n\n: a comment\n\ndata: {\"choices\":[{\"delta\":{\"content\":\"ភៅ\"},\"finish_reason\":null}]}\n\ndata: {\"choices\":[{\"delta\":{},\"finish_reason\":\"stop\"}]}\n\ndata: [DONE]\n\n";

#[tokio::test]
async fn openai_streams_even_when_letters_arrive_in_pieces() {
    let (url, seen) = serve(vec![(200, CHAT.into())], 3).await;
    let (ending, text) = collect(&provider(Kind::Compatible, format!("{url}/v1"))).await;
    assert_eq!(
        (ending.unwrap(), text.as_str()),
        (Ending::Complete, "សៀវភៅ")
    );

    let request = seen.lock().unwrap()[0].clone();
    assert!(request.starts_with("POST /v1/chat/completions "));
    assert!(request.contains("authorization: Bearer test-key"));
    let body = body(&request);
    assert_eq!(body["messages"][0]["content"], "Be brief.");
    assert_eq!(
        body["messages"][1]["content"],
        "<book>The lamp was lit.</book>\n\nWho lit it?"
    );
    assert_eq!(body["messages"][3]["content"], "And why?");
    assert!(body.get("temperature").is_none());
}

#[tokio::test]
async fn an_answer_that_breaks_off_is_an_error() {
    let cut = CHAT
        .split_once("data: {\"choices\":[{\"delta\":{},")
        .unwrap()
        .0;
    let (url, _) = serve(vec![(200, cut.into())], 64).await;
    let (ending, text) = collect(&provider(Kind::Compatible, url)).await;
    assert_eq!(text, "សៀវភៅ");
    assert_eq!(kind(ending), "aiFailed");
}

#[tokio::test]
async fn failures_are_told_apart() {
    let error = |code: &str| format!("{{\"error\":{{\"message\":\"no\",\"code\":\"{code}\"}}}}");
    for (status, code, expected) in [
        (401, "invalid_api_key", "aiKey"),
        (429, "rate_limit", "aiLimit"),
        (404, "model_not_found", "aiModel"),
        (400, "context_length_exceeded", "aiTooLong"),
        (503, "", "aiBusy"),
        // A redirect would take the text somewhere the reader did not agree to.
        (307, "", "aiFailed"),
    ] {
        let (url, _) = serve(vec![(status, error(code))], 64).await;
        let (ending, _) = collect(&provider(Kind::Compatible, url)).await;
        assert_eq!(kind(ending), expected, "{status} {code}");
    }
    // Nothing listens on the discard port.
    let nobody = provider(Kind::Compatible, "http://127.0.0.1:9".into());
    assert_eq!(kind(collect(&nobody).await.0), "aiOffline");
}

#[tokio::test]
async fn ollama_reads_enough_and_asks_where_a_model_runs() {
    let reply = "{\"message\":{\"content\":\"The \"},\"done\":false}\n{\"message\":{\"content\":\"keeper.\"},\"done\":false}\n{\"message\":{\"content\":\"\"},\"done\":true,\"done_reason\":\"stop\"}\n";
    let (url, seen) = serve(vec![(200, "{}".into()), (200, reply.into())], 7).await;
    let mut local = provider(Kind::Ollama, url);
    local.allowed = false;
    let (ending, text) = collect(&local).await;
    assert_eq!(
        (ending.unwrap(), text.as_str()),
        (Ending::Complete, "The keeper.")
    );
    let sent = seen.lock().unwrap().clone();
    assert!(sent[0].starts_with("POST /api/show ") && !sent[0].contains("lamp"));
    assert_eq!(body(&sent[1])["options"]["num_ctx"], 16_384);

    // A model with an ordinary name that runs on someone else's computer.
    let remote = "{\"remote_host\":\"https://ollama.com\"}";
    let (url, seen) = serve(vec![(200, remote.into()), (200, reply.into())], 64).await;
    let mut disguised = provider(Kind::Ollama, url);
    disguised.allowed = false;
    assert_eq!(kind(collect(&disguised).await.0), "aiNotAllowed");
    assert_eq!(seen.lock().unwrap().len(), 1);
}

#[tokio::test]
async fn an_answer_can_be_stopped() {
    let running = Arc::new(Running::default());
    let other = running.clone();
    let waiting = tokio::spawn(async move { other.run(7, std::future::pending()).await });
    while running.table().is_empty() {
        tokio::task::yield_now().await;
    }
    running.stop(7);
    assert_eq!(waiting.await.unwrap().unwrap(), Ending::Stopped);
    assert!(running.table().is_empty());

    // Stopped just before it starts, it never does.
    running.stop(8);
    let work = async { panic!("it was asked anyway") };
    assert_eq!(running.run(8, work).await.unwrap(), Ending::Stopped);
    assert!(running.table().is_empty());
}

const CLAUDE: &str = r#"event: message_start
data: {"type":"message_start","message":{"id":"msg_1","type":"message","role":"assistant","model":"claude-opus-5-6","content":[],"stop_reason":null,"stop_sequence":null,"usage":{"input_tokens":9,"output_tokens":1}}}

event: content_block_start
data: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}

event: content_block_delta
data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"The keeper [1]."}}

event: content_block_stop
data: {"type":"content_block_stop","index":0}

event: message_delta
data: {"type":"message_delta","delta":{"stop_reason":"STOP","stop_sequence":null},"usage":{"output_tokens":5}}

event: message_stop
data: {"type":"message_stop"}

"#;

/// Claude's address is fixed, so these call its module with a client for the test server.
#[tokio::test]
async fn claude_streams_and_reports_refusals() {
    for (stop, expected) in [
        ("end_turn", Ending::Complete),
        ("max_tokens", Ending::Length),
        ("refusal", Ending::Refused),
    ] {
        let (url, seen) = serve(vec![(200, CLAUDE.replace("STOP", stop))], 50).await;
        let mut claude = provider(Kind::Anthropic, String::new());
        claude.settings.model = "claude-opus-5-6".into();
        claude.settings.effort = "low".into();
        let text = Mutex::new(String::new());
        let add = |piece: &str| text.lock().unwrap().push_str(piece);
        let client = claude::client(&url, Some("test-key")).unwrap();
        let ending = claude::stream(client, &claude, &request(), &add).await;
        assert_eq!(ending.unwrap(), expected);
        assert_eq!(*text.lock().unwrap(), "The keeper [1].");

        let sent = seen.lock().unwrap()[0].clone();
        assert!(sent.starts_with("POST /v1/messages"));
        let head = sent.split_once("\r\n\r\n").unwrap().0;
        assert!(
            head.to_lowercase()
                .contains("authorization: bearer test-key"),
            "{head}"
        );
        let body = body(&sent);
        assert_eq!(body["fallbacks"], "default");
        assert_eq!(body["output_config"]["effort"], "low");
        assert_eq!(
            body["messages"][0]["content"][0]["cache_control"]["type"],
            "ephemeral"
        );
        assert_eq!(body["messages"][2]["content"], "And why?");
    }

    let denied =
        r#"{"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}"#;
    let (url, _) = serve(vec![(401, denied.into())], 50).await;
    let client = claude::client(&url, Some("test-key")).unwrap();
    let claude = provider(Kind::Anthropic, String::new());
    let ending = claude::stream(client, &claude, &request(), &|_| {}).await;
    assert_eq!(kind(ending), "aiKey");
}
