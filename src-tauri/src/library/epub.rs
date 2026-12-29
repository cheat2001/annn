//! Reads an EPUB's package file for details and a cover. Nothing in the book is
//! rendered or executed here.

use std::{
    fs::File,
    io::{BufReader, Read},
    path::Path,
};

use percent_encoding::percent_decode_str;
use roxmltree::{Document, Node, ParsingOptions};
use zip::{ZipArchive, result::ZipError};

use crate::error::{AppError, Result};

const MAX_XML: u64 = 16 * 1024 * 1024;
const MAX_COVER: u64 = 32 * 1024 * 1024;

#[derive(Debug, Default)]
pub struct Details {
    pub title: Option<String>,
    pub author: Option<String>,
    pub publisher: Option<String>,
    pub published: Option<String>,
    pub description: Option<String>,
    pub language: Option<String>,
    pub cover: Option<Vec<u8>>,
}

type Archive = ZipArchive<BufReader<File>>;

fn damaged(error: impl std::fmt::Display) -> AppError {
    AppError::DamagedFile(error.to_string())
}

/// `None` when the archive has no such entry. Reads at most `limit` bytes, so a
/// tiny file that unpacks to gigabytes cannot exhaust memory.
fn entry(archive: &mut Archive, name: &str, limit: u64) -> Result<Option<Vec<u8>>> {
    let file = match archive.by_name(name) {
        Ok(file) => file,
        Err(ZipError::FileNotFound) => return Ok(None),
        Err(error) => return Err(damaged(error)),
    };
    let mut bytes = Vec::new();
    file.take(limit + 1)
        .read_to_end(&mut bytes)
        .map_err(damaged)?;
    if bytes.len() as u64 > limit {
        return Err(damaged(format!("{name} is too large")));
    }
    Ok(Some(bytes))
}

fn text(archive: &mut Archive, name: &str) -> Result<Option<String>> {
    Ok(entry(archive, name, MAX_XML)?.map(|bytes| {
        String::from_utf8_lossy(&bytes)
            .trim_start_matches('\u{feff}')
            .to_owned()
    }))
}

fn parse(xml: &str) -> Result<Document<'_>> {
    let options = ParsingOptions {
        allow_dtd: true,
        ..Default::default()
    };
    Document::parse_with_options(xml, options).map_err(damaged)
}

fn elements<'a>(doc: &'a Document<'a>, name: &'a str) -> impl Iterator<Item = Node<'a, 'a>> {
    doc.descendants()
        .filter(move |node| node.is_element() && node.tag_name().name() == name)
}

/// Fonts may be lightly scrambled in any book. Anything else encrypted is DRM.
fn is_protected(archive: &mut Archive) -> Result<bool> {
    let Some(xml) = text(archive, "META-INF/encryption.xml")? else {
        return Ok(false);
    };
    let doc = parse(&xml)?;
    Ok(elements(&doc, "EncryptedData").any(|data| {
        !data
            .children()
            .filter(|node| node.tag_name().name() == "EncryptionMethod")
            .filter_map(|node| node.attribute("Algorithm"))
            .any(|algorithm| {
                matches!(
                    algorithm,
                    "http://www.idpf.org/2008/embedding" | "http://ns.adobe.com/pdf/enc#RC"
                )
            })
    }))
}

/// Resolves a manifest href against the folder that holds the package file.
fn resolve(opf_path: &str, href: &str) -> String {
    let href = percent_decode_str(href).decode_utf8_lossy();
    let mut parts: Vec<&str> = opf_path.split('/').collect();
    parts.pop();
    for part in href.split('/') {
        match part {
            "" | "." => {}
            ".." => {
                parts.pop();
            }
            part => parts.push(part),
        }
    }
    parts.join("/")
}

/// Descriptions often contain HTML. Keep the words, drop the markup.
fn plain_text(html: &str) -> String {
    let mut out = String::new();
    let mut in_tag = false;
    for c in html.chars() {
        match c {
            '<' => in_tag = true,
            '>' if in_tag => {
                in_tag = false;
                out.push(' ');
            }
            c if !in_tag => out.push(c),
            _ => {}
        }
    }
    let out = out
        .replace("&nbsp;", " ")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&amp;", "&");
    out.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn cover_href(opf: &Document) -> Option<String> {
    let items: Vec<_> = elements(opf, "item").collect();
    let href = |item: &Node| item.attribute("href").map(str::to_owned);

    let epub3 = items.iter().find(|item| {
        item.attribute("properties")
            .is_some_and(|p| p.split_whitespace().any(|p| p == "cover-image"))
    });
    let epub2 = || {
        let id = elements(opf, "meta")
            .find(|meta| meta.attribute("name") == Some("cover"))?
            .attribute("content")?;
        items.iter().find(|item| item.attribute("id") == Some(id))
    };
    epub3
        .or_else(epub2)
        .filter(|item| {
            item.attribute("media-type")
                .is_some_and(|t| t.starts_with("image/"))
        })
        .and_then(href)
}

pub fn read(path: &Path) -> Result<Details> {
    let mut archive = ZipArchive::new(BufReader::new(File::open(path)?)).map_err(damaged)?;
    let container = text(&mut archive, "META-INF/container.xml")?
        .ok_or_else(|| damaged("META-INF/container.xml is missing"))?;
    let opf_path = {
        let doc = parse(&container)?;
        elements(&doc, "rootfile")
            .find_map(|node| node.attribute("full-path"))
            .ok_or_else(|| damaged("no package file is listed"))?
            .to_owned()
    };
    if is_protected(&mut archive)? {
        return Err(AppError::ProtectedFile);
    }
    let xml = text(&mut archive, &opf_path)?.ok_or_else(|| damaged("package file is missing"))?;
    let opf = parse(&xml)?;
    if elements(&opf, "itemref").next().is_none() {
        return Err(damaged("the book has no chapters"));
    }

    let all = |name| -> Vec<String> {
        elements(&opf, name)
            .filter(|node| node.tag_name().namespace() == Some("http://purl.org/dc/elements/1.1/"))
            .map(|node| {
                let words: String = node
                    .descendants()
                    .filter(Node::is_text)
                    .filter_map(|node| node.text())
                    .collect();
                plain_text(&words)
            })
            .filter(|value| !value.is_empty())
            .collect()
    };
    let first = |name| all(name).into_iter().next();
    let authors = all("creator");

    // A missing or broken cover is no reason to refuse the book.
    let cover = cover_href(&opf)
        .and_then(|href| {
            entry(&mut archive, &resolve(&opf_path, &href), MAX_COVER)
                .ok()
                .flatten()
        })
        .and_then(|bytes| super::cover::prepare(&bytes).ok());

    Ok(Details {
        title: first("title"),
        author: (!authors.is_empty()).then(|| authors.join(", ")),
        publisher: first("publisher"),
        published: first("date"),
        description: first("description"),
        language: first("language"),
        cover,
    })
}

#[cfg(test)]
pub(super) mod tests {
    use std::io::{Cursor, Write};

    use zip::{ZipWriter, write::SimpleFileOptions};

    use super::*;

    pub fn write_epub(path: &Path, title: &str, extra: &[(&str, &[u8])]) {
        let mut zip = ZipWriter::new(File::create(path).unwrap());
        let opf = format!(
            r#"<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0">
            <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
              <dc:title>{title}</dc:title>
              <dc:creator>First Author</dc:creator><dc:creator>Second Author</dc:creator>
              <dc:language>km</dc:language>
              <dc:description>&lt;p&gt;Warm &amp;amp; quiet.&lt;/p&gt;</dc:description>
            </metadata>
            <manifest>
              <item id="c" href="../images/my%20cover.png" media-type="image/png" properties="cover-image"/>
              <item id="one" href="one.xhtml" media-type="application/xhtml+xml"/>
            </manifest><spine><itemref idref="one"/></spine></package>"#
        );
        let container = br#"<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/book.opf"/></rootfiles></container>"#;
        let mut png = Cursor::new(Vec::new());
        image::RgbImage::new(20, 30)
            .write_to(&mut png, image::ImageFormat::Png)
            .unwrap();
        let files: [(&str, &[u8]); 4] = [
            ("mimetype", b"application/epub+zip"),
            ("META-INF/container.xml", container),
            ("OEBPS/book.opf", opf.as_bytes()),
            ("images/my cover.png", png.get_ref()),
        ];
        for (name, bytes) in files.iter().chain(extra) {
            zip.start_file(*name, SimpleFileOptions::default()).unwrap();
            zip.write_all(bytes).unwrap();
        }
        zip.finish().unwrap();
    }

    #[test]
    fn reads_details_and_cover() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("book.epub");
        write_epub(&path, "អាន", &[]);
        let details = read(&path).unwrap();
        assert_eq!(details.title.as_deref(), Some("អាន"));
        assert_eq!(
            details.author.as_deref(),
            Some("First Author, Second Author")
        );
        assert_eq!(details.description.as_deref(), Some("Warm & quiet."));
        assert!(details.cover.is_some());
    }

    #[test]
    fn tells_drm_apart_from_scrambled_fonts() {
        let encryption = |algorithm: &str| {
            format!(
                r#"<encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><EncryptedData xmlns="http://www.w3.org/2001/04/xmlenc#"><EncryptionMethod Algorithm="{algorithm}"/></EncryptedData></encryption>"#
            )
        };
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("book.epub");
        let fonts = encryption("http://www.idpf.org/2008/embedding");
        write_epub(
            &path,
            "Fonts",
            &[("META-INF/encryption.xml", fonts.as_bytes())],
        );
        assert!(read(&path).is_ok());

        let drm = encryption("http://www.w3.org/2001/04/xmlenc#aes128-cbc");
        write_epub(
            &path,
            "Locked",
            &[("META-INF/encryption.xml", drm.as_bytes())],
        );
        assert!(matches!(read(&path), Err(AppError::ProtectedFile)));
    }
}
