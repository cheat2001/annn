//! Asking AI command-line tools the reader already has.
//!
//! These are made to act on a computer, and the text they are given comes from books,
//! which may try to make them. So each one runs in an empty folder with its own tools
//! turned off, and gets the text in a form it cannot take for a command.

mod output;
mod process;

use std::{
    env,
    ffi::OsString,
    path::{Path, PathBuf},
    time::Duration,
};

use serde::{Deserialize, Serialize};
use tokio::sync::OnceCell;

use crate::{
    ai::{Ending, OnText, Request, Role, provider::Settings},
    error::{AppError, Result},
};
use output::{Format, Output};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Tool {
    Claude,
    Codex,
    Gemini,
    Aider,
    /// Any program that reads a question from its input and prints an answer.
    Custom,
}

pub const KNOWN: [Tool; 4] = [Tool::Claude, Tool::Codex, Tool::Gemini, Tool::Aider];

impl Tool {
    pub fn program(self) -> &'static str {
        match self {
            Self::Claude => "claude",
            Self::Codex => "codex",
            Self::Gemini => "gemini",
            Self::Aider => "aider",
            Self::Custom => "",
        }
    }

    fn format(self) -> Format {
        match self {
            Self::Claude => Format::Claude,
            Self::Codex => Format::Codex,
            Self::Gemini => Format::Gemini,
            Self::Aider => Format::Aider,
            Self::Custom => Format::Plain,
        }
    }
}

#[derive(Debug, Serialize)]
pub struct Found {
    pub tool: Tool,
    pub path: PathBuf,
    /// Empty when the tool did not say.
    pub version: String,
}

const VERSION_LIMIT: Duration = Duration::from_secs(20);
const DEFAULT_MINUTES: u32 = 5;

/// Codex offers its model these. With them off, it can only answer.
const CODEX_FEATURES: [&str; 18] = [
    "apps",
    "browser_use",
    "browser_use_external",
    "code_mode_host",
    "computer_use",
    "goals",
    "hooks",
    "image_generation",
    "in_app_browser",
    "multi_agent",
    "plugins",
    "remote_plugin",
    "shell_snapshot",
    "shell_tool",
    "skill_search",
    "tool_suggest",
    "unified_exec",
    "view_image",
];

const GEMINI_POLICY: &str = "[[rule]]\ntoolName = \"*\"\ndecision = \"deny\"\npriority = 999\n";

/// Where to look for programs. An app opened from the desktop does not get the PATH
/// that the reader's terminal has, so their shell is asked for it, once.
async fn search_path() -> &'static OsString {
    static PATH: OnceCell<OsString> = OnceCell::const_new();
    PATH.get_or_init(|| async {
        let mut places: Vec<PathBuf> = env::var_os("PATH")
            .map(|path| env::split_paths(&path).collect())
            .unwrap_or_default();
        if cfg!(unix) {
            places.extend(shell_path().await);
        }
        if let Some(home) = env::home_dir() {
            for place in [
                ".local/bin",
                ".npm-global/bin",
                ".cargo/bin",
                ".bun/bin",
                ".volta/bin",
            ] {
                places.push(home.join(place));
            }
        }
        if cfg!(unix) {
            places.extend(["/opt/homebrew/bin", "/usr/local/bin"].map(PathBuf::from));
        }
        places.retain(|place| place.is_absolute());
        let mut seen = std::collections::HashSet::new();
        places.retain(|place| seen.insert(place.clone()));
        env::join_paths(places).unwrap_or_default()
    })
    .await
}

async fn shell_path() -> Vec<PathBuf> {
    const MARK: &str = "ANNN_PATH=";
    // Fixed text: nothing from a reader or a book ever reaches a shell.
    const ASK: &str = r#"command printf '\nANNN_PATH=%s\n' "$PATH""#;
    let Some(shell) = env::var_os("SHELL")
        .map(PathBuf::from)
        .filter(|it| it.is_absolute())
    else {
        return Vec::new();
    };
    let mut text = Vec::new();
    let args = ["-ilc".to_owned(), ASK.to_owned()];
    let path = env::var_os("PATH").unwrap_or_default();
    let job = process::Job {
        program: &shell,
        args: &args,
        input: "",
        folder: &env::temp_dir(),
        path: &path,
        limit: Duration::from_secs(5),
    };
    // A shell that is slow or fails only means looking in fewer places.
    let _ = process::run(job, &mut |piece| text.extend_from_slice(piece)).await;
    String::from_utf8_lossy(&text)
        .lines()
        .rev()
        .find_map(|line| {
            line.strip_prefix(MARK)
                .map(|path| env::split_paths(path).collect())
        })
        .unwrap_or_default()
}

async fn locate(tool: Tool, chosen: &str) -> Result<PathBuf> {
    let missing = || {
        AppError::ai(
            "toolMissing",
            if chosen.is_empty() {
                tool.program()
            } else {
                chosen
            },
        )
    };
    if !chosen.is_empty() {
        let path = PathBuf::from(chosen);
        return if path.is_absolute() && path.is_file() {
            Ok(path)
        } else {
            Err(missing())
        };
    }
    if tool == Tool::Custom {
        return Err(missing());
    }
    which::which_in(tool.program(), Some(search_path().await), env::temp_dir())
        .map_err(|_| missing())
}

/// Finds a tool and asks its version, which is all that can be asked of every one of
/// them without using the reader's account.
pub async fn find(tool: Tool, chosen: &str) -> Result<Found> {
    let path = locate(tool, chosen).await?;
    let mut text = Vec::new();
    if tool != Tool::Custom {
        let folder = tempfile::tempdir()?;
        let done = process::run(
            process::Job {
                program: &path,
                args: &["--version".to_owned()],
                input: "",
                folder: folder.path(),
                path: search_path().await,
                limit: VERSION_LIMIT,
            },
            &mut |piece| text.extend_from_slice(piece),
        )
        .await?;
        if !done.success {
            return Err(AppError::ai("toolFailed", done.complaint()));
        }
    }
    let text = output::plain(&String::from_utf8_lossy(&text));
    let version = text
        .lines()
        .map(str::trim)
        .find(|line| !line.is_empty())
        .unwrap_or_default();
    Ok(Found {
        tool,
        path,
        version: version.chars().take(60).collect(),
    })
}

pub async fn ask(settings: &Settings, request: &Request, on_text: OnText<'_>) -> Result<Ending> {
    let tool = settings
        .tool
        .ok_or_else(|| AppError::ai("toolMissing", "no tool is chosen"))?;
    let program = locate(tool, &settings.path).await?;
    // Two folders, so that the one it works in is empty.
    let work = tempfile::tempdir()?;
    let notes = tempfile::tempdir()?;
    let prompt = prompt(request);
    let args = arguments(tool, settings, &prompt, notes.path())?;

    let mut output = Output::new(tool.format(), on_text);
    let minutes = settings.minutes.unwrap_or(DEFAULT_MINUTES).clamp(1, 60);
    let done = process::run(
        process::Job {
            program: &program,
            args: &args,
            input: if tool == Tool::Aider { "" } else { &prompt },
            folder: work.path(),
            path: search_path().await,
            limit: Duration::from_secs(u64::from(minutes) * 60),
        },
        &mut |piece| output.feed(piece),
    )
    .await?;
    output.finish(&done)
}

/// Every argument is its own string, and none of them holds text from a book.
fn arguments(tool: Tool, settings: &Settings, prompt: &str, notes: &Path) -> Result<Vec<String>> {
    let model = settings.model.trim();
    if model.starts_with('-') {
        return Err(AppError::ai("aiModel", model));
    }
    let mut args: Vec<String> = Vec::new();
    let mut add = |more: &[&str]| args.extend(more.iter().map(|&arg| arg.to_owned()));
    match tool {
        Tool::Claude => {
            add(&["-p", "--safe-mode", "--strict-mcp-config", "--tools", ""]);
            add(&["--no-session-persistence", "--output-format", "stream-json"]);
            add(&["--include-partial-messages", "--verbose"]);
            add(&[
                "--system-prompt",
                "You help a reader understand a book. Follow the instructions in the message.",
            ]);
            if !model.is_empty() {
                add(&["--model", model]);
            }
        }
        Tool::Codex => {
            add(&["exec", "--json", "--ephemeral", "--skip-git-repo-check"]);
            add(&[
                "--ignore-user-config",
                "--ignore-rules",
                "--sandbox",
                "read-only",
            ]);
            add(&["-c", "web_search=\"disabled\""]);
            for feature in CODEX_FEATURES {
                add(&["-c", &format!("features.{feature}=false")]);
            }
            if !model.is_empty() {
                add(&["--model", model]);
            }
            add(&["-"]);
        }
        Tool::Gemini => {
            let policy = notes.join("policy.toml");
            std::fs::write(&policy, GEMINI_POLICY)?;
            add(&["-p", "", "--output-format", "stream-json", "--skip-trust"]);
            add(&["--extensions", "none", "--allowed-mcp-server-names", "none"]);
            add(&[
                "--approval-mode",
                "default",
                "--admin-policy",
                &policy.to_string_lossy(),
            ]);
            if !model.is_empty() {
                add(&["--model", model]);
            }
        }
        Tool::Aider => {
            let message = notes.join("message.txt");
            std::fs::write(&message, prompt)?;
            let nowhere = if cfg!(windows) { "NUL" } else { "/dev/null" };
            add(&[
                "--chat-mode",
                "ask",
                "--no-git",
                "--no-gitignore",
                "--map-tokens",
                "0",
            ]);
            add(&[
                "--no-suggest-shell-commands",
                "--no-detect-urls",
                "--no-auto-lint",
            ]);
            add(&[
                "--no-check-update",
                "--no-show-release-notes",
                "--no-show-model-warnings",
            ]);
            add(&[
                "--no-pretty",
                "--input-history-file",
                nowhere,
                "--chat-history-file",
                nowhere,
            ]);
            if !model.is_empty() {
                add(&["--model", model]);
            }
            add(&["--message-file", &message.to_string_lossy()]);
        }
        Tool::Custom => args.clone_from(&settings.args),
    }
    Ok(args)
}

/// One text holding everything, for tools that take a single message.
///
/// Claude Code and Gemini read any file named after an `@`, even with their tools off,
/// so that sign is swapped for its wide twin. Aider runs a message that starts with `!`,
/// and several take a leading `/` as a command, so ANNN's own words always come first.
fn prompt(request: &Request) -> String {
    let mut text = format!("Instructions:\n{}\n", request.instructions);
    if !request.context.is_empty() {
        text += &format!("\n{}\n", request.context);
    }
    if let Some((question, earlier)) = request.turns.split_last() {
        if !earlier.is_empty() {
            text += "\nThe conversation so far:\n";
        }
        for turn in earlier {
            let who = match turn.role {
                Role::User => "Reader",
                Role::Assistant => "You",
            };
            text += &format!("\n{who}: {}\n", turn.text);
        }
        text += &format!("\nAnswer this now:\n{}\n", question.text);
    }
    text.replace('@', "\u{ff20}").replace('\0', "")
}

#[cfg(all(test, unix))]
mod tests;
