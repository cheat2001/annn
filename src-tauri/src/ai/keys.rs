//! API keys, in the operating system's credential store: Keychain, Credential Manager or
//! the Secret Service. An entry names the address its key is for, so a key can never be
//! read for another one.

use std::path::Path;

use super::provider::Provider;
use crate::error::Result;

const SERVICE: &str = "app.annn.reader";

pub struct Keys {
    /// Desktop tests must not touch the real credential store.
    #[cfg(feature = "e2e")]
    test_file: std::path::PathBuf,
}

fn account(provider: &Provider, origin: &str) -> String {
    format!("provider {} at {origin}", provider.id)
}

impl Keys {
    #[cfg_attr(not(feature = "e2e"), allow(unused_variables))]
    pub fn new(data: &Path) -> Self {
        Self {
            #[cfg(feature = "e2e")]
            test_file: data.join("test-keys.json"),
        }
    }

    pub fn read(&self, provider: &Provider) -> Result<Option<String>> {
        if !provider.has_key() {
            return Ok(None);
        }
        self.get(&account(provider, &provider.key_origin))
    }

    /// Stores a key for the provider's current address. Returns that address.
    pub fn save(&self, provider: &Provider, key: &str) -> Result<String> {
        let origin = provider.origin();
        self.set(&account(provider, &origin), key)?;
        Ok(origin)
    }

    pub fn remove(&self, provider: &Provider) -> Result<()> {
        if provider.key_origin.is_empty() {
            return Ok(());
        }
        self.delete(&account(provider, &provider.key_origin))
    }
}

#[cfg(not(feature = "e2e"))]
impl Keys {
    fn get(&self, account: &str) -> Result<Option<String>> {
        match keyring::Entry::new(SERVICE, account)?.get_password() {
            Ok(key) => Ok(Some(key)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(error) => Err(error.into()),
        }
    }

    fn set(&self, account: &str, key: &str) -> Result<()> {
        Ok(keyring::Entry::new(SERVICE, account)?.set_password(key)?)
    }

    fn delete(&self, account: &str) -> Result<()> {
        match keyring::Entry::new(SERVICE, account)?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(error) => Err(error.into()),
        }
    }
}

#[cfg(feature = "e2e")]
impl Keys {
    fn all(&self) -> std::collections::HashMap<String, String> {
        std::fs::read(&self.test_file)
            .ok()
            .and_then(|json| serde_json::from_slice(&json).ok())
            .unwrap_or_default()
    }

    fn get(&self, account: &str) -> Result<Option<String>> {
        Ok(self.all().remove(&format!("{SERVICE} {account}")))
    }

    fn set(&self, account: &str, key: &str) -> Result<()> {
        let mut all = self.all();
        all.insert(format!("{SERVICE} {account}"), key.into());
        Ok(std::fs::write(&self.test_file, serde_json::to_vec(&all)?)?)
    }

    fn delete(&self, account: &str) -> Result<()> {
        let mut all = self.all();
        all.remove(&format!("{SERVICE} {account}"));
        Ok(std::fs::write(&self.test_file, serde_json::to_vec(&all)?)?)
    }
}

#[cfg(all(test, not(feature = "e2e")))]
mod tests {
    use super::*;
    use crate::ai::provider::{Kind, Settings};

    /// Uses the real credential store, which build servers often lack. Run it with
    /// `cargo test -- --ignored credential_store`.
    #[test]
    #[ignore = "uses the real credential store"]
    fn credential_store_keeps_and_forgets_a_key() {
        let keys = Keys::new(Path::new(""));
        let mut provider = Provider {
            id: -1,
            kind: Kind::Compatible,
            name: "ANNN test".into(),
            settings: Settings {
                base_url: "https://annn-test.invalid".into(),
                ..Default::default()
            },
            key_origin: String::new(),
            allowed: false,
        };
        provider.key_origin = keys.save(&provider, "not-a-real-key").unwrap();
        assert_eq!(
            keys.read(&provider).unwrap().as_deref(),
            Some("not-a-real-key")
        );
        keys.remove(&provider).unwrap();
        assert_eq!(keys.read(&provider).unwrap(), None);
    }
}
