use serde::{Deserialize, Serialize};
use url::{Host, Url};

use crate::{
    cli::Tool,
    error::{AppError, Result},
};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Kind {
    Anthropic,
    Openai,
    /// Any server that speaks OpenAI's chat protocol.
    Compatible,
    Ollama,
    /// A command-line tool on this computer.
    Tool,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    /// Only for `Compatible` and `Ollama`; the others have one address.
    pub base_url: String,
    pub model: String,
    /// How hard Claude thinks. Empty leaves it to the model.
    pub effort: String,
    /// Empty leaves it to the provider.
    pub temperature: Option<f64>,
    /// About how much the model can read at once, in tokens.
    pub context_tokens: Option<u32>,
    /// Where Ollama says it really runs this model, when that is somewhere else.
    pub remote_host: String,
    /// The rest is only for `Tool`.
    pub tool: Option<Tool>,
    /// The program, when ANNN should not look for it.
    pub path: String,
    /// What to start a custom program with.
    pub args: Vec<String>,
    /// How long it may take.
    pub minutes: Option<u32>,
}

#[derive(Debug, Clone)]
pub struct Provider {
    pub id: i64,
    pub kind: Kind,
    pub name: String,
    pub settings: Settings,
    pub key_origin: String,
    pub allowed: bool,
}

/// What the interface sees. There is no way for it to read a key.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderInfo {
    id: i64,
    kind: Kind,
    name: String,
    settings: Settings,
    allowed: bool,
    has_key: bool,
    /// Whether text stays on this computer.
    local: bool,
    destination: String,
}

impl Provider {
    pub fn info(self) -> ProviderInfo {
        ProviderInfo {
            has_key: self.has_key(),
            local: self.is_local(),
            destination: self.destination(),
            id: self.id,
            kind: self.kind,
            name: self.name,
            settings: self.settings,
            allowed: self.allowed,
        }
    }

    /// The address without a trailing slash. Text from books travels encrypted, except
    /// to this computer or its own network.
    pub fn base_url(&self) -> Result<String> {
        #[cfg(feature = "e2e")]
        if let (Kind::Anthropic | Kind::Openai, Ok(url)) =
            (self.kind, std::env::var("ANNN_E2E_AI_URL"))
        {
            return Ok(url);
        }
        let address = match self.kind {
            Kind::Anthropic => return Ok("https://api.anthropic.com".into()),
            Kind::Openai => return Ok("https://api.openai.com/v1".into()),
            Kind::Ollama if self.settings.base_url.trim().is_empty() => "http://127.0.0.1:11434",
            Kind::Compatible | Kind::Ollama => self.settings.base_url.trim(),
            Kind::Tool => return Ok(String::new()),
        };
        let bad = || AppError::ai("aiAddress", address);
        let url = Url::parse(address).map_err(|_| bad())?;
        let safe = match url.scheme() {
            "https" => true,
            "http" => is_nearby(&url),
            _ => false,
        };
        if !safe || !url.username().is_empty() || url.password().is_some() {
            return Err(bad());
        }
        Ok(url.as_str().trim_end_matches('/').to_owned())
    }

    /// Scheme, host and port: who a key belongs to.
    pub fn origin(&self) -> String {
        self.base_url()
            .ok()
            .and_then(|url| Url::parse(&url).ok())
            .map(|url| url.origin().ascii_serialization())
            .unwrap_or_default()
    }

    pub fn has_key(&self) -> bool {
        !self.key_origin.is_empty() && self.key_origin == self.origin()
    }

    /// Where text goes, in words the reader can check.
    pub fn destination(&self) -> String {
        if self.kind == Kind::Tool {
            let Settings {
                tool, path, args, ..
            } = &self.settings;
            let name = tool.map(Tool::program).filter(|_| path.is_empty());
            return [&[name.unwrap_or(path).to_owned()], args.as_slice()]
                .concat()
                .join(" ");
        }
        let origin = match self.kind {
            Kind::Ollama if !self.settings.remote_host.is_empty() => {
                self.settings.remote_host.clone()
            }
            Kind::Ollama if is_cloud_model(&self.settings.model) => "https://ollama.com".into(),
            _ => self.origin(),
        };
        let host = origin
            .split_once("://")
            .map_or(origin.as_str(), |(_, host)| host);
        host.to_owned()
    }

    /// Only Ollama says whether a model runs here. Another server on this computer could
    /// be passing everything on, so it is treated as if it did.
    pub fn is_local(&self) -> bool {
        self.kind == Kind::Ollama
            && self.settings.remote_host.is_empty()
            && !is_cloud_model(&self.settings.model)
            && Url::parse(&self.origin()).is_ok_and(|url| is_loopback(&url))
    }

    pub fn check_allowed(&self) -> Result<()> {
        if self.allowed || self.is_local() {
            Ok(())
        } else {
            Err(AppError::NotAllowed(self.destination()))
        }
    }
}

/// Ollama runs these on its own servers, under names like "kimi-k2.6:cloud".
fn is_cloud_model(model: &str) -> bool {
    model.ends_with(":cloud") || model.ends_with("-cloud")
}

fn is_loopback(url: &Url) -> bool {
    match url.host() {
        Some(Host::Domain(name)) => name == "localhost",
        Some(Host::Ipv4(ip)) => ip.is_loopback(),
        Some(Host::Ipv6(ip)) => ip.is_loopback(),
        None => false,
    }
}

/// This computer, or another one in the same home or office.
fn is_nearby(url: &Url) -> bool {
    is_loopback(url)
        || match url.host() {
            Some(Host::Domain(name)) => name.ends_with(".local"),
            Some(Host::Ipv4(ip)) => ip.is_private(),
            _ => false,
        }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn provider(kind: Kind, base_url: &str, model: &str) -> Provider {
        Provider {
            id: 1,
            kind,
            name: "Test".into(),
            settings: Settings {
                base_url: base_url.into(),
                model: model.into(),
                ..Default::default()
            },
            key_origin: String::new(),
            allowed: false,
        }
    }

    #[test]
    fn only_models_running_here_count_as_local() {
        let local = |kind, url, model| provider(kind, url, model).is_local();
        assert!(local(Kind::Ollama, "", "qwen3"));
        assert!(local(Kind::Ollama, "http://localhost:11434/", "qwen3"));
        assert!(!local(Kind::Ollama, "", "kimi-k2.6:cloud"));
        assert!(!local(Kind::Ollama, "", "gpt-oss:120b-cloud"));
        assert!(!local(Kind::Ollama, "http://192.168.1.9:11434", "qwen3"));
        assert!(!local(
            Kind::Ollama,
            "http://localhost.evil.example",
            "qwen3"
        ));
        assert!(!local(Kind::Compatible, "http://localhost:1234/v1", "a"));
        assert!(provider(Kind::Anthropic, "", "a").check_allowed().is_err());
        let cloud = provider(Kind::Ollama, "", "kimi-k2.6:cloud");
        assert_eq!(cloud.destination(), "ollama.com");
    }

    #[test]
    fn text_is_never_sent_unencrypted_over_the_internet() {
        let ok = |url| provider(Kind::Compatible, url, "a").base_url().is_ok();
        assert!(ok("https://api.example.com/v1/"));
        assert!(ok("http://127.0.0.1:1234/v1"));
        assert!(ok("http://192.168.0.4:8000"));
        assert!(ok("http://studio.local:8000"));
        assert!(!ok("http://api.example.com/v1"));
        assert!(!ok("https://name:secret@example.com"));
        assert!(!ok("file:///etc/passwd"));
        assert!(!ok("api.example.com"));
    }

    #[test]
    fn a_key_belongs_to_one_address() {
        let mut mine = provider(Kind::Compatible, "https://one.example/v1", "a");
        mine.key_origin = "https://one.example".into();
        assert!(mine.has_key());
        mine.settings.base_url = "https://two.example/v1".into();
        assert!(!mine.has_key());
    }
}
