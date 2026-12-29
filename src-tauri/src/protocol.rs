//! Serves books and covers to the interface as `annn://localhost/book/<id>` and
//! `annn://localhost/cover/<id>`. The interface can only name a library book, so
//! it has no way to read any other file.

use std::{
    fs::File,
    io::{Read, Seek, SeekFrom},
};

use percent_encoding::percent_decode_str;
use tauri::{
    Manager, Runtime, UriSchemeContext, UriSchemeResponder,
    http::{Request, Response, StatusCode, header},
};

use crate::{
    database::{Database, books},
    error::{AppError, Result},
    library::import::is_book,
};

pub const SCHEME: &str = "annn";

pub fn handle<R: Runtime>(
    context: UriSchemeContext<'_, R>,
    request: Request<Vec<u8>>,
    responder: UriSchemeResponder,
) {
    let app = context.app_handle().clone();
    std::thread::spawn(move || {
        let response = respond(&app.state::<Database>(), &request).unwrap_or_else(|error| {
            let status = match error {
                AppError::NotFound(_) => StatusCode::NOT_FOUND,
                AppError::Io(e) if e.kind() == std::io::ErrorKind::NotFound => {
                    StatusCode::NOT_FOUND
                }
                _ => StatusCode::INTERNAL_SERVER_ERROR,
            };
            reply(status, "text/plain", Vec::new())
        });
        responder.respond(response);
    });
}

fn reply(status: StatusCode, mime: &str, body: Vec<u8>) -> Response<Vec<u8>> {
    let mut response = Response::new(body);
    *response.status_mut() = status;
    let headers = response.headers_mut();
    if let Ok(mime) = mime.parse() {
        headers.insert(header::CONTENT_TYPE, mime);
    }
    headers.insert(
        header::ACCESS_CONTROL_ALLOW_ORIGIN,
        header::HeaderValue::from_static("*"),
    );
    response
}

/// Part or all of a book. The file can change between two readings, and a browser that kept
/// parts of the old one would mix them with the new. Older versions of WebKit do keep them.
fn book(status: StatusCode, body: Vec<u8>) -> Response<Vec<u8>> {
    let mut response = reply(status, "application/octet-stream", body);
    response.headers_mut().insert(
        header::CACHE_CONTROL,
        header::HeaderValue::from_static("no-store"),
    );
    response
}

fn respond(database: &Database, request: &Request<Vec<u8>>) -> Result<Response<Vec<u8>>> {
    let path = percent_decode_str(request.uri().path()).decode_utf8_lossy();
    let mut parts = path.trim_matches('/').split('/');
    let (kind, id) = (parts.next(), parts.next().and_then(|id| id.parse().ok()));
    match (kind, id) {
        (Some("cover"), Some(id)) => {
            let image = database.with(|conn| books::cover(conn, id))?;
            Ok(reply(StatusCode::OK, "image/jpeg", image))
        }
        (Some("book"), Some(id)) => {
            let path = database.with(|conn| books::path(conn, id))?;
            // A restored library can name any file. Only books are handed out.
            if !is_book(path.as_ref()) {
                return Err(AppError::NotFound("book"));
            }
            let mut file = File::open(path)?;
            let size = file.metadata()?.len();
            let range = request
                .headers()
                .get(header::RANGE)
                .and_then(|value| value.to_str().ok());
            let Some(range) = range else {
                let mut body = Vec::with_capacity(size as usize);
                file.read_to_end(&mut body)?;
                return Ok(book(StatusCode::OK, body));
            };
            let Some((start, end)) = parse_range(range, size) else {
                return Ok(reply(
                    StatusCode::RANGE_NOT_SATISFIABLE,
                    "text/plain",
                    Vec::new(),
                ));
            };
            file.seek(SeekFrom::Start(start))?;
            let mut body = Vec::new();
            file.take(end - start + 1).read_to_end(&mut body)?;
            let mut response = book(StatusCode::PARTIAL_CONTENT, body);
            if let Ok(value) = format!("bytes {start}-{end}/{size}").parse() {
                response.headers_mut().insert(header::CONTENT_RANGE, value);
            }
            Ok(response)
        }
        _ => Err(AppError::NotFound("page")),
    }
}

/// Parses `bytes=start-end`, the only form the PDF engine asks for.
fn parse_range(value: &str, size: u64) -> Option<(u64, u64)> {
    let (start, end) = value.strip_prefix("bytes=")?.split_once('-')?;
    let start: u64 = start.parse().ok()?;
    let last = size.checked_sub(1)?;
    let end = if end.is_empty() {
        last
    } else {
        end.parse::<u64>().ok()?.min(last)
    };
    (start <= end).then_some((start, end))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_ranges() {
        assert_eq!(parse_range("bytes=0-9", 100), Some((0, 9)));
        assert_eq!(parse_range("bytes=90-200", 100), Some((90, 99)));
        assert_eq!(parse_range("bytes=5-", 100), Some((5, 99)));
        for bad in [
            "bytes=100-",
            "bytes=9-2",
            "bytes=-5",
            "lines=0-1",
            "bytes=0-",
        ] {
            assert_eq!(
                parse_range(bad, if bad == "bytes=0-" { 0 } else { 100 }),
                None
            );
        }
    }

    #[test]
    fn serves_only_library_books() {
        let dir = tempfile::tempdir().unwrap();
        let database = Database::new(dir.path().join("data"));
        let path = dir.path().join("a.pdf");
        std::fs::write(&path, "%PDF-1.7 hello").unwrap();
        let (id, _) = crate::library::import::import(&database, &path).unwrap();
        let get = |url: String, range: Option<&str>| {
            let mut request = Request::builder().uri(url);
            if let Some(range) = range {
                request = request.header(header::RANGE, range);
            }
            respond(&database, &request.body(Vec::new()).unwrap())
        };
        let part = get(format!("annn://localhost/book%2F{id}"), Some("bytes=1-3")).unwrap();
        assert_eq!(part.status(), StatusCode::PARTIAL_CONTENT);
        assert_eq!(part.body(), b"PDF");
        let whole = get(format!("annn://localhost/book/{id}"), None).unwrap();
        for response in [part, whole] {
            assert_eq!(response.headers()[header::CACHE_CONTROL], "no-store");
        }
        std::fs::write(&path, "no longer a book").unwrap();
        assert!(get(format!("annn://localhost/book/{id}"), None).is_err());
        assert!(get("annn://localhost/book/999".into(), None).is_err());
        assert!(get("annn://localhost/book/..%2F..%2Fetc%2Fpasswd".into(), None).is_err());
    }
}
