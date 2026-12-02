use crate::config::atomic_write;
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::DialogExt;

pub const MAX_WALLPAPER_BYTES: usize = 10 * 1024 * 1024; // 10 Mio
const WALLPAPER_EXTENSIONS: [(&str, &str); 3] = [
    ("png", "image/png"),
    ("jpg", "image/jpeg"),
    ("webp", "image/webp"),
];

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WallpaperPickResult {
    pub cancelled: bool,
    pub data_url: Option<String>,
    pub file_name: Option<String>,
}

/// Détecte le format d'image autorisé uniquement à partir de ses octets magiques (PNG, JPEG, WebP).
pub fn detect_image_format(bytes: &[u8]) -> Option<(&'static str, &'static str)> {
    if bytes.len() >= 8 && bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        return Some(("png", "image/png"));
    }
    if bytes.len() >= 3 && bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        return Some(("jpg", "image/jpeg"));
    }
    if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        return Some(("webp", "image/webp"));
    }
    None
}

/// Encodage Base64 standard (RFC 4648) sans dépendance externe.
pub fn encode_base64(input: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(input.len().div_ceil(3) * 4);
    let (chunks, rem) = input.as_chunks::<3>();

    for chunk in chunks {
        let n = (u32::from(chunk[0]) << 16) | (u32::from(chunk[1]) << 8) | u32::from(chunk[2]);
        out.push(TABLE[((n >> 18) & 0x3f) as usize] as char);
        out.push(TABLE[((n >> 12) & 0x3f) as usize] as char);
        out.push(TABLE[((n >> 6) & 0x3f) as usize] as char);
        out.push(TABLE[(n & 0x3f) as usize] as char);
    }

    if rem.len() == 1 {
        let n = u32::from(rem[0]) << 16;
        out.push(TABLE[((n >> 18) & 0x3f) as usize] as char);
        out.push(TABLE[((n >> 12) & 0x3f) as usize] as char);
        out.push('=');
        out.push('=');
    } else if rem.len() == 2 {
        let n = (u32::from(rem[0]) << 16) | (u32::from(rem[1]) << 8);
        out.push(TABLE[((n >> 18) & 0x3f) as usize] as char);
        out.push(TABLE[((n >> 12) & 0x3f) as usize] as char);
        out.push(TABLE[((n >> 6) & 0x3f) as usize] as char);
        out.push('=');
    }

    out
}

fn to_data_url(mime: &str, bytes: &[u8]) -> String {
    format!("data:{mime};base64,{}", encode_base64(bytes))
}

fn app_config_dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_config_dir()
        .map_err(|e| format!("Impossible de résoudre le dossier de configuration : {e}"))
}

pub fn clear_wallpaper_in_dir(dir: &Path) -> Result<(), String> {
    for (ext, _) in WALLPAPER_EXTENSIONS {
        let path = dir.join(format!("wallpaper.{ext}"));
        if path.exists() {
            fs::remove_file(&path)
                .map_err(|e| format!("Impossible de supprimer l'ancien fond d'écran : {e}"))?;
        }
    }
    Ok(())
}

pub fn save_wallpaper_from_bytes(dir: &Path, bytes: &[u8]) -> Result<String, String> {
    if bytes.is_empty() {
        return Err("Le fichier image sélectionné est vide.".to_string());
    }
    if bytes.len() > MAX_WALLPAPER_BYTES {
        return Err(format!(
            "Image trop volumineuse ({:.1} Mo, maximum autorisé : 10 Mo).",
            bytes.len() as f64 / (1024.0 * 1024.0)
        ));
    }
    let Some((ext, mime)) = detect_image_format(bytes) else {
        return Err("Format d'image non pris en charge (utilisez PNG, JPG ou WebP).".to_string());
    };

    clear_wallpaper_in_dir(dir)?;
    let target = dir.join(format!("wallpaper.{ext}"));
    atomic_write(&target, bytes)?;
    Ok(to_data_url(mime, bytes))
}

pub fn load_wallpaper_from_dir(dir: &Path) -> Result<Option<String>, String> {
    for (ext, _) in WALLPAPER_EXTENSIONS {
        let path = dir.join(format!("wallpaper.{ext}"));
        if path.exists() {
            let metadata = fs::metadata(&path)
                .map_err(|e| format!("Impossible de lire le fond d'écran : {e}"))?;
            if metadata.len() as usize > MAX_WALLPAPER_BYTES {
                return Ok(None);
            }
            let bytes = fs::read(&path)
                .map_err(|e| format!("Impossible de charger le fond d'écran : {e}"))?;
            if let Some((_, mime)) = detect_image_format(&bytes) {
                return Ok(Some(to_data_url(mime, &bytes)));
            }
        }
    }
    Ok(None)
}

#[tauri::command]
pub async fn pick_wallpaper_dialog(app: AppHandle) -> Result<WallpaperPickResult, String> {
    let dir = app_config_dir(&app)?;
    let app_clone = app.clone();

    let selected = tauri::async_runtime::spawn_blocking(move || {
        app_clone
            .dialog()
            .file()
            .set_title("Choisir une image de fond pour Aether")
            .add_filter("Images (PNG, JPG, WebP)", &["png", "jpg", "jpeg", "webp"])
            .blocking_pick_file()
    })
    .await
    .map_err(|e| format!("Erreur de la boîte de dialogue d'image : {e}"))?;

    let Some(file_path) = selected else {
        return Ok(WallpaperPickResult {
            cancelled: true,
            data_url: None,
            file_name: None,
        });
    };

    let src = file_path
        .into_path()
        .map_err(|e| format!("Chemin de fichier invalide : {e}"))?;

    let metadata = fs::metadata(&src)
        .map_err(|e| format!("Impossible d'accéder à l'image sélectionnée : {e}"))?;
    if metadata.len() as usize > MAX_WALLPAPER_BYTES {
        return Err(format!(
            "Image trop volumineuse ({:.1} Mo, maximum autorisé : 10 Mo).",
            metadata.len() as f64 / (1024.0 * 1024.0)
        ));
    }

    let bytes =
        fs::read(&src).map_err(|e| format!("Impossible de lire l'image sélectionnée : {e}"))?;
    let data_url = save_wallpaper_from_bytes(&dir, &bytes)?;
    let file_name = src
        .file_name()
        .and_then(|n| n.to_str())
        .map(ToOwned::to_owned);

    Ok(WallpaperPickResult {
        cancelled: false,
        data_url: Some(data_url),
        file_name,
    })
}

#[tauri::command]
pub fn get_wallpaper_data_url(app: AppHandle) -> Result<Option<String>, String> {
    let dir = app_config_dir(&app)?;
    load_wallpaper_from_dir(&dir)
}

#[tauri::command]
pub fn clear_wallpaper(app: AppHandle) -> Result<(), String> {
    let dir = app_config_dir(&app)?;
    clear_wallpaper_in_dir(&dir)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn unique_temp_dir(name: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("clock")
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("aether-wallpaper-{name}-{nanos}"));
        fs::create_dir_all(&dir).expect("create temp dir");
        dir
    }

    #[test]
    fn encode_base64_matches_rfc4648_vectors() {
        assert_eq!(encode_base64(b""), "");
        assert_eq!(encode_base64(b"f"), "Zg==");
        assert_eq!(encode_base64(b"fo"), "Zm8=");
        assert_eq!(encode_base64(b"foo"), "Zm9v");
        assert_eq!(encode_base64(b"Aether"), "QWV0aGVy");
    }

    #[test]
    fn detect_image_format_checks_magic_bytes() {
        assert_eq!(
            detect_image_format(b"\x89PNG\r\n\x1a\nrest"),
            Some(("png", "image/png"))
        );
        assert_eq!(
            detect_image_format(&[0xFF, 0xD8, 0xFF, 0xE0]),
            Some(("jpg", "image/jpeg"))
        );
        assert_eq!(
            detect_image_format(b"RIFF\x00\x00\x00\x00WEBP"),
            Some(("webp", "image/webp"))
        );
        assert_eq!(detect_image_format(b"<svg></svg>"), None);
    }

    #[test]
    fn save_load_and_clear_wallpaper_roundtrip() {
        let dir = unique_temp_dir("roundtrip");
        let fake_png = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR";

        let saved_url = save_wallpaper_from_bytes(&dir, fake_png).expect("save png");
        assert!(saved_url.starts_with("data:image/png;base64,"));

        let loaded = load_wallpaper_from_dir(&dir)
            .expect("load")
            .expect("some url");
        assert_eq!(loaded, saved_url);

        clear_wallpaper_in_dir(&dir).expect("clear");
        assert!(
            load_wallpaper_from_dir(&dir)
                .expect("load after clear")
                .is_none()
        );

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn save_wallpaper_rejects_invalid_format_and_oversized_payload() {
        let dir = unique_temp_dir("reject");
        assert!(save_wallpaper_from_bytes(&dir, b"not-an-image").is_err());

        let mut huge = b"\x89PNG\r\n\x1a\n".to_vec();
        huge.resize(MAX_WALLPAPER_BYTES + 1, 0);
        assert!(save_wallpaper_from_bytes(&dir, &huge).is_err());

        let _ = fs::remove_dir_all(&dir);
    }
}
