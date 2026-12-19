use crate::db::AI_PROVIDERS;
use crate::error::{AppError, AppResult};

/// Service name used in Windows Credential Manager / macOS Keychain / Secret Service.
const KEYRING_SERVICE: &str = "com.mochibar.app";

fn ensure_known_provider(provider: &str) -> AppResult<()> {
    if AI_PROVIDERS.contains(&provider) {
        Ok(())
    } else {
        Err(AppError::Validation(format!(
            "Unknown AI provider: {provider}"
        )))
    }
}

fn account_name(provider: &str) -> String {
    format!("api_key:{provider}")
}

fn entry(provider: &str) -> AppResult<keyring::Entry> {
    ensure_known_provider(provider)?;
    keyring::Entry::new(KEYRING_SERVICE, &account_name(provider))
        .map_err(|e| AppError::Keyring(format!("Could not open the OS keyring: {e}")))
}

/// Stores a provider API key in the OS credential vault. Never touches SQLite.
pub fn set_api_key(provider: &str, api_key: &str) -> AppResult<()> {
    let secret = api_key.trim();
    if secret.is_empty() {
        return Err(AppError::Validation("API key cannot be empty.".into()));
    }
    if secret.len() > 4096 {
        return Err(AppError::Validation("API key is too long.".into()));
    }
    entry(provider)?
        .set_password(secret)
        .map_err(|e| AppError::Keyring(format!("Could not save the API key in the OS keyring: {e}")))
}

/// Reads a provider API key from the OS credential vault, if one is stored.
pub fn get_api_key(provider: &str) -> AppResult<Option<String>> {
    match entry(provider)?.get_password() {
        Ok(secret) => Ok(Some(secret)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(AppError::Keyring(format!(
            "Could not read the API key from the OS keyring: {e}"
        ))),
    }
}

/// Removes a provider API key from the OS credential vault. Missing entries are ignored.
pub fn delete_api_key(provider: &str) -> AppResult<()> {
    match entry(provider)?.delete_credential() {
        Ok(()) => Ok(()),
        Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(AppError::Keyring(format!(
            "Could not remove the API key from the OS keyring: {e}"
        ))),
    }
}

/// Reports whether a key exists for each supported provider (never returns key material).
pub fn get_api_key_status() -> std::collections::HashMap<String, bool> {
    let mut map = std::collections::HashMap::new();
    for provider in AI_PROVIDERS {
        let has_key = match get_api_key(provider) {
            Ok(Some(secret)) => !secret.is_empty(),
            _ => false,
        };
        map.insert((*provider).to_string(), has_key);
    }
    map
}
