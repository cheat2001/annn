use std::{ffi::OsStr, path::Path, process::Stdio, time::Duration};

use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    process::{Child, Command},
    time::timeout,
};

use super::output;
use crate::error::{AppError, Result};

/// Far more than any answer. A tool that prints without end is stopped here.
const MOST_OUTPUT: usize = 16 << 20;
const KEPT_ERRORS: usize = 4 << 10;
#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

pub struct Job<'a> {
    pub program: &'a Path,
    pub args: &'a [String],
    pub input: &'a str,
    pub folder: &'a Path,
    /// The PATH to give it: many tools are scripts that need Node or Python.
    pub path: &'a OsStr,
    pub limit: Duration,
}

pub struct Done {
    pub success: bool,
    code: Option<i32>,
    errors: Vec<u8>,
}

impl Done {
    /// What the tool said went wrong, or at least how it ended.
    pub fn complaint(&self) -> String {
        let text = output::plain(&String::from_utf8_lossy(&self.errors));
        match (text.trim(), self.code) {
            ("", Some(code)) => format!("it ended with code {code}"),
            ("", None) => "it was ended by the system".into(),
            (text, _) => text.to_owned(),
        }
    }
}

/// Ends a tool and everything it started, when the reader stops it or time runs out.
/// Several tools are a script that starts the real program, which would live on.
struct Family {
    child: Child,
    over: bool,
}

impl Drop for Family {
    fn drop(&mut self) {
        let Some(id) = self.child.id().filter(|_| !self.over) else {
            return;
        };
        #[cfg(unix)]
        if let Some(group) = i32::try_from(id)
            .ok()
            .and_then(rustix::process::Pid::from_raw)
        {
            let _ = rustix::process::kill_process_group(group, rustix::process::Signal::KILL);
        }
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            // Waits for it, because it finds the others through the first one, which must
            // still be there.
            let _ = std::process::Command::new("taskkill")
                .args(["/T", "/F", "/PID", &id.to_string()])
                .creation_flags(CREATE_NO_WINDOW)
                .stdin(Stdio::null())
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .status();
        }
        let _ = self.child.start_kill();
    }
}

/// Runs a program without a shell. Dropping the future ends the program.
pub async fn run(job: Job<'_>, on_output: &mut (dyn FnMut(&[u8]) + Send)) -> Result<Done> {
    let mut command = Command::new(job.program);
    command
        .args(job.args)
        .current_dir(job.folder)
        .env("PATH", job.path)
        .env("NO_COLOR", "1")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    #[cfg(unix)]
    command.process_group(0);
    #[cfg(windows)]
    command.creation_flags(CREATE_NO_WINDOW);
    let child = command
        .spawn()
        .map_err(|error| AppError::ai("toolFailed", error))?;
    let mut family = Family { child, over: false };
    let child = &mut family.child;
    let (stdin, stdout, stderr) = (child.stdin.take(), child.stdout.take(), child.stderr.take());

    let write = async {
        if let Some(mut stdin) = stdin {
            // A tool may answer without reading everything, which is its business.
            let _ = stdin.write_all(job.input.as_bytes()).await;
        }
    };
    let read = async {
        let Some(mut stdout) = stdout else {
            return Ok(());
        };
        let mut buffer = vec![0; 16 << 10];
        let mut total = 0;
        loop {
            let count = stdout.read(&mut buffer).await?;
            if count == 0 {
                return Ok(());
            }
            total += count;
            if total > MOST_OUTPUT {
                return Err(AppError::ai("toolFailed", "it printed too much"));
            }
            on_output(&buffer[..count]);
        }
    };
    let listen = async {
        let mut kept = Vec::new();
        let Some(mut stderr) = stderr else {
            return kept;
        };
        let mut buffer = vec![0; 4 << 10];
        while let Ok(count @ 1..) = stderr.read(&mut buffer).await {
            kept.extend_from_slice(&buffer[..count]);
            if kept.len() > KEPT_ERRORS {
                kept.drain(..kept.len() - KEPT_ERRORS);
            }
        }
        kept
    };
    let work = async {
        let (read, errors, ()) = tokio::join!(read, listen, write);
        read?;
        Ok::<_, AppError>((errors, child.wait().await?))
    };
    let (errors, status) = timeout(job.limit, work).await.map_err(|_| {
        AppError::ai(
            "aiTimeout",
            format!("no answer in {} s", job.limit.as_secs()),
        )
    })??;
    family.over = true;
    Ok(Done {
        success: status.success(),
        code: status.code(),
        errors,
    })
}
