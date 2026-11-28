use crate::config::{atomic_write, sync_home_assistant_url};
use reqwest::header::{AUTHORIZATION, CONTENT_TYPE, HeaderMap, HeaderValue};
use serde::{Deserialize, Serialize};
use std::fmt;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;
use tauri::{AppHandle, Manager};

const CREDENTIALS_FILE_NAME: &str = "ha-credentials.json";
const DEFAULT_HA_URL: &str = "http://localhost:8123";
const REQUEST_TIMEOUT_SECS: u64 = 10;

/// Identifiants locaux Home Assistant, stockés séparément de la configuration portable.
/// L'implémentation Debug masque volontairement le jeton pour éviter toute fuite dans les logs.
#[derive(Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct HaCredentials {
    pub url: String,
    pub token: String,
}

impl fmt::Debug for HaCredentials {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("HaCredentials")
            .field("url", &self.url)
            .field("token", &"[REDACTED]")
            .finish()
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HaCredentialsStatus {
    pub url: String,
    pub has_token: bool,
    pub token_preview: Option<String>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HaWsCredentials {
    pub url: String,
    pub token: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HaConnectionTestResult {
    pub ok: bool,
    pub url: String,
    pub version: String,
    pub location_name: String,
    pub entity_count: usize,
}

#[derive(Debug, Deserialize)]
struct HaApiConfigResponse {
    #[serde(default)]
    version: String,
    #[serde(default)]
    location_name: String,
}

pub fn normalize_ha_url(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim().trim_end_matches('/');
    if trimmed.is_empty() {
        return Err("L'URL Home Assistant est requise.".to_string());
    }
    if trimmed.len() > 512 {
        return Err("L'URL Home Assistant dépasse 512 caractères.".to_string());
    }
    let rest = trimmed
        .strip_prefix("http://")
        .or_else(|| trimmed.strip_prefix("https://"))
        .ok_or_else(|| {
            "L'URL Home Assistant doit commencer par http:// ou https://.".to_string()
        })?;
    let authority = rest.split('/').next().unwrap_or("");
    if authority.is_empty() {
        return Err("L'URL Home Assistant doit contenir un nom d'hôte valide.".to_string());
    }
    if authority.contains('@') {
        return Err(
            "L'URL Home Assistant ne doit pas contenir d'identifiants intégrés.".to_string(),
        );
    }
    if trimmed.chars().any(char::is_whitespace) {
        return Err("L'URL Home Assistant ne doit pas contenir d'espaces.".to_string());
    }
    Ok(trimmed.to_string())
}

pub fn validate_token(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("Le jeton d'accès longue durée Home Assistant est requis.".to_string());
    }
    if trimmed.len() > 4096 {
        return Err("Le jeton d'accès dépasse la taille maximale autorisée.".to_string());
    }
    if trimmed.bytes().any(|b| b < 0x21 || b == 0x7f) {
        return Err("Le jeton d'accès contient des caractères non autorisés.".to_string());
    }
    Ok(trimmed.to_string())
}

pub fn is_valid_ha_identifier(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 64
        && value
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_')
}

pub fn mask_token(token: &str) -> String {
    let chars: Vec<char> = token.chars().collect();
    if chars.len() <= 8 {
        return "••••••••".to_string();
    }
    let start: String = chars[..4].iter().collect();
    let end: String = chars[chars.len() - 4..].iter().collect();
    format!("{start}••••{end}")
}

fn credentials_file_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_config_dir()
        .map_err(|e| format!("Impossible de résoudre le dossier de configuration : {e}"))?;
    Ok(dir.join(CREDENTIALS_FILE_NAME))
}

pub fn load_credentials_from_path(path: &Path) -> Result<Option<HaCredentials>, String> {
    if !path.exists() {
        return Ok(None);
    }
    let bytes =
        fs::read(path).map_err(|e| format!("Impossible de lire les identifiants locaux : {e}"))?;
    let creds: HaCredentials = serde_json::from_slice(&bytes)
        .map_err(|e| format!("Fichier d'identifiants Home Assistant invalide : {e}"))?;
    let url = normalize_ha_url(&creds.url)?;
    let token = validate_token(&creds.token)?;
    Ok(Some(HaCredentials { url, token }))
}

pub fn save_credentials_to_path(
    path: &Path,
    url: &str,
    token_input: Option<&str>,
) -> Result<HaCredentials, String> {
    let normalized_url = normalize_ha_url(url)?;
    let existing = load_credentials_from_path(path).ok().flatten();

    let resolved_token = match token_input.map(str::trim).filter(|t| !t.is_empty()) {
        Some(new_token) => validate_token(new_token)?,
        None => match existing {
            Some(prev) => prev.token,
            None => {
                return Err("Le jeton d'accès longue durée Home Assistant est requis.".to_string());
            }
        },
    };

    let creds = HaCredentials {
        url: normalized_url,
        token: resolved_token,
    };
    let mut json = serde_json::to_string_pretty(&creds)
        .map_err(|e| format!("Erreur de sérialisation des identifiants : {e}"))?;
    json.push('\n');
    atomic_write(path, json.as_bytes())?;
    Ok(creds)
}

pub fn clear_credentials_at(path: &Path) -> Result<(), String> {
    if path.exists() {
        fs::remove_file(path)
            .map_err(|e| format!("Impossible de supprimer les identifiants locaux : {e}"))?;
    }
    Ok(())
}

fn build_http_client(token: &str) -> Result<reqwest::Client, String> {
    let mut headers = HeaderMap::new();
    let auth_value = HeaderValue::from_str(&format!("Bearer {token}"))
        .map_err(|_| "Le jeton Home Assistant contient des caractères invalides.".to_string())?;
    headers.insert(AUTHORIZATION, auth_value);
    headers.insert(CONTENT_TYPE, HeaderValue::from_static("application/json"));

    reqwest::Client::builder()
        .default_headers(headers)
        .timeout(Duration::from_secs(REQUEST_TIMEOUT_SECS))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|e| format!("Impossible d'initialiser le client HTTP : {e}"))
}

fn format_reqwest_error(err: &reqwest::Error) -> String {
    if err.is_timeout() {
        return "Délai d'attente dépassé (Home Assistant ne répond pas dans les temps)."
            .to_string();
    }
    if err.is_connect() {
        return "Connexion refusée : vérifiez que Home Assistant est bien démarré et que l'URL est correcte."
            .to_string();
    }
    format!("Erreur réseau lors de l'appel à Home Assistant : {err}")
}

fn format_status_error(status: reqwest::StatusCode) -> String {
    match status.as_u16() {
        401 => "Authentification refusée (401) : vérifiez votre jeton d'accès longue durée."
            .to_string(),
        403 => "Accès interdit (403) par Home Assistant.".to_string(),
        404 => "Endpoint API introuvable (404) : vérifiez l'URL de Home Assistant.".to_string(),
        code => format!("Home Assistant a répondu avec le code HTTP {code}."),
    }
}

#[tauri::command]
pub fn get_ha_credentials_status(app: AppHandle) -> Result<HaCredentialsStatus, String> {
    let path = credentials_file_path(&app)?;
    match load_credentials_from_path(&path)? {
        Some(creds) => Ok(HaCredentialsStatus {
            url: creds.url,
            has_token: true,
            token_preview: Some(mask_token(&creds.token)),
        }),
        None => Ok(HaCredentialsStatus {
            url: DEFAULT_HA_URL.to_string(),
            has_token: false,
            token_preview: None,
        }),
    }
}

#[tauri::command]
pub fn get_ha_ws_credentials(app: AppHandle) -> Result<Option<HaWsCredentials>, String> {
    let path = credentials_file_path(&app)?;
    Ok(load_credentials_from_path(&path)?.map(|c| HaWsCredentials {
        url: c.url,
        token: c.token,
    }))
}

#[tauri::command]
pub fn save_ha_credentials(
    app: AppHandle,
    url: String,
    token: Option<String>,
) -> Result<HaCredentialsStatus, String> {
    let path = credentials_file_path(&app)?;
    let creds = save_credentials_to_path(&path, &url, token.as_deref())?;
    let _ = sync_home_assistant_url(&app, &creds.url);
    Ok(HaCredentialsStatus {
        url: creds.url,
        has_token: true,
        token_preview: Some(mask_token(&creds.token)),
    })
}

#[tauri::command]
pub fn clear_ha_credentials(app: AppHandle) -> Result<(), String> {
    let path = credentials_file_path(&app)?;
    clear_credentials_at(&path)
}

#[tauri::command]
pub async fn test_ha_connection(
    app: AppHandle,
    url: String,
    token: Option<String>,
) -> Result<HaConnectionTestResult, String> {
    let normalized_url = normalize_ha_url(&url)?;
    let resolved_token = match token.as_deref().map(str::trim).filter(|t| !t.is_empty()) {
        Some(t) => validate_token(t)?,
        None => {
            let path = credentials_file_path(&app)?;
            load_credentials_from_path(&path)?
                .map(|c| c.token)
                .ok_or_else(|| {
                    "Veuillez saisir votre jeton d'accès longue durée pour tester la connexion."
                        .to_string()
                })?
        }
    };

    let client = build_http_client(&resolved_token)?;

    let config_resp = client
        .get(format!("{normalized_url}/api/config"))
        .send()
        .await
        .map_err(|e| format_reqwest_error(&e))?;

    if !config_resp.status().is_success() {
        return Err(format_status_error(config_resp.status()));
    }

    let api_config: HaApiConfigResponse = config_resp
        .json()
        .await
        .map_err(|e| format!("Réponse /api/config inattendue de Home Assistant : {e}"))?;

    let states_resp = client
        .get(format!("{normalized_url}/api/states"))
        .send()
        .await
        .map_err(|e| format_reqwest_error(&e))?;

    if !states_resp.status().is_success() {
        return Err(format_status_error(states_resp.status()));
    }

    let states: Vec<serde_json::Value> = states_resp
        .json()
        .await
        .map_err(|e| format!("Réponse /api/states inattendue de Home Assistant : {e}"))?;

    Ok(HaConnectionTestResult {
        ok: true,
        url: normalized_url,
        version: if api_config.version.is_empty() {
            "inconnue".to_string()
        } else {
            api_config.version
        },
        location_name: if api_config.location_name.is_empty() {
            "Home Assistant".to_string()
        } else {
            api_config.location_name
        },
        entity_count: states.len(),
    })
}

#[tauri::command]
pub async fn call_ha_service(
    app: AppHandle,
    domain: String,
    service: String,
    service_data: Option<serde_json::Value>,
) -> Result<serde_json::Value, String> {
    if !is_valid_ha_identifier(&domain) {
        return Err(format!("Domaine Home Assistant invalide : '{domain}'."));
    }
    if !is_valid_ha_identifier(&service) {
        return Err(format!("Service Home Assistant invalide : '{service}'."));
    }

    let path = credentials_file_path(&app)?;
    let creds = load_credentials_from_path(&path)?.ok_or_else(|| {
        "Home Assistant n'est pas configuré : enregistrez votre URL et jeton dans Paramètres."
            .to_string()
    })?;

    let client = build_http_client(&creds.token)?;
    let payload = service_data.unwrap_or_else(|| serde_json::json!({}));

    let resp = client
        .post(format!("{}/api/services/{domain}/{service}", creds.url))
        .json(&payload)
        .send()
        .await
        .map_err(|e| format_reqwest_error(&e))?;

    if !resp.status().is_success() {
        return Err(format_status_error(resp.status()));
    }

    resp.json::<serde_json::Value>()
        .await
        .map_err(|e| format!("Réponse JSON invalide du service Home Assistant : {e}"))
}

#[tauri::command]
pub async fn get_ha_states(app: AppHandle) -> Result<serde_json::Value, String> {
    let path = credentials_file_path(&app)?;
    let creds = load_credentials_from_path(&path)?
        .ok_or_else(|| "Home Assistant n'est pas configuré.".to_string())?;

    let client = build_http_client(&creds.token)?;
    let resp = client
        .get(format!("{}/api/states", creds.url))
        .send()
        .await
        .map_err(|e| format_reqwest_error(&e))?;

    if !resp.status().is_success() {
        return Err(format_status_error(resp.status()));
    }

    resp.json::<serde_json::Value>()
        .await
        .map_err(|e| format!("Réponse /api/states invalide : {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn unique_temp_file(name: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("clock")
            .as_nanos();
        std::env::temp_dir()
            .join(format!("aether-ha-test-{name}-{nanos}"))
            .join(CREDENTIALS_FILE_NAME)
    }

    #[test]
    fn normalize_url_accepts_valid_and_strips_trailing_slash() {
        assert_eq!(
            normalize_ha_url("  http://localhost:8123/  ").expect("valid"),
            "http://localhost:8123"
        );
        assert_eq!(
            normalize_ha_url("https://home.local:8123///").expect("valid https"),
            "https://home.local:8123"
        );
    }

    #[test]
    fn normalize_url_rejects_bad_scheme_and_credentials() {
        assert!(normalize_ha_url("ftp://localhost:8123").is_err());
        assert!(normalize_ha_url("http://user:pass@localhost:8123").is_err());
        assert!(normalize_ha_url("   ").is_err());
        assert!(normalize_ha_url("http://local host:8123").is_err());
    }

    #[test]
    fn validate_identifier_rejects_path_traversal() {
        assert!(is_valid_ha_identifier("light"));
        assert!(is_valid_ha_identifier("turn_on"));
        assert!(!is_valid_ha_identifier("../admin"));
        assert!(!is_valid_ha_identifier("light/turn_on"));
        assert!(!is_valid_ha_identifier("Light"));
        assert!(!is_valid_ha_identifier(""));
    }

    #[test]
    fn validate_token_rejects_newlines_and_empty() {
        assert_eq!(
            validate_token("  eyJhbGciOiJIUzI1NiJ9.payload.sig  ").expect("valid token"),
            "eyJhbGciOiJIUzI1NiJ9.payload.sig"
        );
        assert!(validate_token("").is_err());
        assert!(validate_token("abc\r\nX-Injected: 1").is_err());
    }

    #[test]
    fn credentials_save_reload_keep_token_and_clear() {
        let path = unique_temp_file("lifecycle");
        let dir = path.parent().expect("parent").to_path_buf();

        assert!(load_credentials_from_path(&path).expect("empty").is_none());

        let saved =
            save_credentials_to_path(&path, "http://localhost:8123/", Some("my-secret-jwt"))
                .expect("save");
        assert_eq!(saved.url, "http://localhost:8123");
        assert_eq!(saved.token, "my-secret-jwt");

        // Mise à jour de l'URL sans ressaisir le token -> conserve le token existant
        let updated =
            save_credentials_to_path(&path, "http://192.168.1.31:8123", None).expect("keep token");
        assert_eq!(updated.url, "http://192.168.1.31:8123");
        assert_eq!(updated.token, "my-secret-jwt");

        let reloaded = load_credentials_from_path(&path)
            .expect("reload")
            .expect("present");
        assert_eq!(reloaded, updated);

        clear_credentials_at(&path).expect("clear");
        assert!(load_credentials_from_path(&path).expect("gone").is_none());

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn debug_redacts_token_and_mask_hides_middle() {
        let creds = HaCredentials {
            url: "http://localhost:8123".to_string(),
            token: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.supersecret".to_string(),
        };
        let debug_str = format!("{creds:?}");
        assert!(!debug_str.contains("supersecret"));
        assert!(debug_str.contains("[REDACTED]"));

        let masked = mask_token(&creds.token);
        assert_eq!(masked, "eyJh••••cret");
        assert_eq!(mask_token("short"), "••••••••");
    }
}
