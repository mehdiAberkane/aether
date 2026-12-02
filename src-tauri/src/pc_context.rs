use crate::config::load_current_config;
use serde::Serialize;
use std::sync::Arc;
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};

pub const PC_CONTEXT_SNAPSHOT_EVENT: &str = "aether:pc-context-snapshot";
pub const PC_CONTEXT_TRANSITION_EVENT: &str = "aether:pc-context-event";
const POLL_INTERVAL_MS: u64 = 2000;
const DEFAULT_IDLE_THRESHOLD_MINUTES: u32 = 5;

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PcContextSnapshot {
    pub supported: bool,
    pub session_locked: bool,
    pub idle_seconds: u64,
    pub is_idle: bool,
    pub mic_in_use: bool,
    pub camera_in_use: bool,
    pub on_air: bool,
    pub on_air_apps: Vec<String>,
    pub is_fullscreen: bool,
    pub foreground_process: Option<String>,
    pub idle_threshold_minutes: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PcContextEventPayload {
    pub event: String,
    pub previous_process: Option<String>,
    pub snapshot: PcContextSnapshot,
}

pub struct PcContextState {
    latest: Mutex<PcContextSnapshot>,
    idle_threshold_minutes: AtomicU32,
    stop_flag: Arc<AtomicBool>,
}

impl PcContextState {
    pub fn new(idle_threshold_minutes: u32) -> Self {
        let clamped = clamp_idle_minutes(idle_threshold_minutes);
        Self {
            latest: Mutex::new(PcContextSnapshot {
                supported: cfg!(windows),
                idle_threshold_minutes: clamped,
                ..PcContextSnapshot::default()
            }),
            idle_threshold_minutes: AtomicU32::new(clamped),
            stop_flag: Arc::new(AtomicBool::new(false)),
        }
    }

    pub fn idle_threshold_minutes(&self) -> u32 {
        self.idle_threshold_minutes.load(Ordering::Relaxed)
    }

    pub fn set_idle_threshold_minutes(&self, minutes: u32) -> u32 {
        let clamped = clamp_idle_minutes(minutes);
        self.idle_threshold_minutes
            .store(clamped, Ordering::Relaxed);
        if let Ok(mut guard) = self.latest.lock() {
            guard.idle_threshold_minutes = clamped;
            guard.is_idle = guard.idle_seconds >= u64::from(clamped) * 60;
        }
        clamped
    }

    pub fn snapshot(&self) -> PcContextSnapshot {
        self.latest.lock().map(|g| g.clone()).unwrap_or_default()
    }

    pub fn stop(&self) {
        self.stop_flag.store(true, Ordering::Relaxed);
    }
}

pub fn clamp_idle_minutes(minutes: u32) -> u32 {
    minutes.clamp(1, 240)
}

/// Calcule la liste ordonnée des transitions contextuelles entre deux snapshots.
pub fn compute_context_transitions(
    prev: &PcContextSnapshot,
    next: &PcContextSnapshot,
) -> Vec<PcContextEventPayload> {
    let mut events = Vec::new();

    if !prev.session_locked && next.session_locked {
        events.push(PcContextEventPayload {
            event: "session_locked".to_string(),
            previous_process: None,
            snapshot: next.clone(),
        });
    } else if prev.session_locked && !next.session_locked {
        events.push(PcContextEventPayload {
            event: "session_unlocked".to_string(),
            previous_process: None,
            snapshot: next.clone(),
        });
    }

    if !prev.is_idle && next.is_idle {
        events.push(PcContextEventPayload {
            event: "idle_start".to_string(),
            previous_process: None,
            snapshot: next.clone(),
        });
    } else if prev.is_idle && !next.is_idle {
        events.push(PcContextEventPayload {
            event: "idle_end".to_string(),
            previous_process: None,
            snapshot: next.clone(),
        });
    }

    if !prev.on_air && next.on_air {
        events.push(PcContextEventPayload {
            event: "on_air_start".to_string(),
            previous_process: None,
            snapshot: next.clone(),
        });
    } else if prev.on_air && !next.on_air {
        events.push(PcContextEventPayload {
            event: "on_air_end".to_string(),
            previous_process: None,
            snapshot: next.clone(),
        });
    }

    if !prev.is_fullscreen && next.is_fullscreen {
        events.push(PcContextEventPayload {
            event: "fullscreen_start".to_string(),
            previous_process: prev.foreground_process.clone(),
            snapshot: next.clone(),
        });
    } else if prev.is_fullscreen && !next.is_fullscreen {
        events.push(PcContextEventPayload {
            event: "fullscreen_end".to_string(),
            previous_process: prev.foreground_process.clone(),
            snapshot: next.clone(),
        });
    }

    if prev.foreground_process != next.foreground_process {
        events.push(PcContextEventPayload {
            event: "app_changed".to_string(),
            previous_process: prev.foreground_process.clone(),
            snapshot: next.clone(),
        });
    }

    events
}

/// Indique si deux snapshots diffèrent sur des champs observables significatifs
/// (évite d'émettre un événement toutes les 2 secondes uniquement parce que `idle_seconds` s'incrémente).
fn has_meaningful_ui_change(prev: &PcContextSnapshot, next: &PcContextSnapshot) -> bool {
    prev.supported != next.supported
        || prev.session_locked != next.session_locked
        || prev.is_idle != next.is_idle
        || prev.mic_in_use != next.mic_in_use
        || prev.camera_in_use != next.camera_in_use
        || prev.on_air != next.on_air
        || prev.on_air_apps != next.on_air_apps
        || prev.is_fullscreen != next.is_fullscreen
        || prev.foreground_process != next.foreground_process
        || prev.idle_threshold_minutes != next.idle_threshold_minutes
        || (prev.idle_seconds / 15) != (next.idle_seconds / 15)
}

/// Extrait le nom de fichier exécutable depuis un chemin Windows (ex. `C:\...\Code.exe` -> `Code.exe`)
/// ou une clé ConsentStore `NonPackaged` (ex. `C:#Program Files#Discord#Discord.exe` -> `Discord.exe`).
pub fn extract_friendly_app_name(raw: &str) -> Option<String> {
    let normalized = raw.replace('#', "\\");
    let leaf = normalized
        .rsplit(['\\', '/'])
        .next()
        .map(str::trim)
        .unwrap_or("");
    if leaf.is_empty() {
        return None;
    }
    // Pour les apps UWP/MSIX (ex. `MSTeams_8wekyb3d8bbwe`), on garde le préfixe lisible.
    if let Some((prefix, suffix)) = leaf.rsplit_once('_')
        && !prefix.is_empty()
        && suffix.len() >= 10
        && suffix.bytes().all(|b| b.is_ascii_alphanumeric())
    {
        return Some(prefix.to_string());
    }
    Some(leaf.to_string())
}

#[cfg(windows)]
mod win_probe {
    use super::{PcContextSnapshot, extract_friendly_app_name};
    use std::collections::BTreeSet;
    use std::ffi::OsString;
    use std::os::windows::ffi::{OsStrExt, OsStringExt};
    use windows_sys::Win32::Foundation::{CloseHandle, FALSE, HWND, RECT};
    use windows_sys::Win32::Graphics::Gdi::{
        GetMonitorInfoW, MONITOR_DEFAULTTONEAREST, MONITORINFO, MonitorFromWindow,
    };
    use windows_sys::Win32::System::Registry::{
        HKEY, HKEY_CURRENT_USER, KEY_READ, REG_QWORD, RegCloseKey, RegEnumKeyExW, RegOpenKeyExW,
        RegQueryValueExW,
    };
    use windows_sys::Win32::System::StationsAndDesktops::{
        CloseDesktop, DESKTOP_SWITCHDESKTOP, OpenInputDesktop,
    };
    use windows_sys::Win32::System::SystemInformation::GetTickCount64;
    use windows_sys::Win32::System::Threading::{
        OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION, QueryFullProcessImageNameW,
    };
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        GetClassNameW, GetForegroundWindow, GetWindowRect, GetWindowThreadProcessId,
    };

    fn to_wide_null(s: &str) -> Vec<u16> {
        OsString::from(s)
            .encode_wide()
            .chain(std::iter::once(0))
            .collect()
    }

    fn is_session_locked() -> bool {
        // SAFETY: appel Win32 standard sans pointeur mutable; le handle ouvert est fermé aussitôt.
        unsafe {
            let desktop = OpenInputDesktop(0, FALSE, DESKTOP_SWITCHDESKTOP);
            if desktop.is_null() {
                return true;
            }
            CloseDesktop(desktop);
            false
        }
    }

    fn get_idle_seconds() -> u64 {
        // SAFETY: `LASTINPUTINFO` est initialisé avec `cbSize` avant l'appel Win32.
        unsafe {
            let mut info = LASTINPUTINFO {
                cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32,
                dwTime: 0,
            };
            if GetLastInputInfo(&mut info) == 0 {
                return 0;
            }
            let now_ms = GetTickCount64();
            let last_ms = u64::from(info.dwTime);
            // `dwTime` est un compteur 32 bits en ms; on calcule l'écart en u32 wrap-safe.
            let now_low = now_ms as u32;
            let diff_ms = now_low.wrapping_sub(last_ms as u32);
            u64::from(diff_ms / 1000)
        }
    }

    fn read_reg_qword(key: HKEY, value_name: &str) -> Option<u64> {
        let wide = to_wide_null(value_name);
        let mut data: u64 = 0;
        let mut data_len = std::mem::size_of::<u64>() as u32;
        let mut reg_type: u32 = 0;
        // SAFETY: les tampons et longueurs passés à `RegQueryValueExW` correspondent à `u64`.
        let status = unsafe {
            RegQueryValueExW(
                key,
                wide.as_ptr(),
                std::ptr::null(),
                &mut reg_type,
                (&mut data as *mut u64).cast::<u8>(),
                &mut data_len,
            )
        };
        if status == 0 && reg_type == REG_QWORD {
            Some(data)
        } else {
            None
        }
    }

    fn scan_consent_subkeys(parent: HKEY, apps: &mut BTreeSet<String>) {
        let mut index: u32 = 0;
        loop {
            let mut name_buf = [0u16; 512];
            let mut name_len = name_buf.len() as u32;
            // SAFETY: tampon UTF-16 valide de 512 éléments.
            let status = unsafe {
                RegEnumKeyExW(
                    parent,
                    index,
                    name_buf.as_mut_ptr(),
                    &mut name_len,
                    std::ptr::null(),
                    std::ptr::null_mut(),
                    std::ptr::null_mut(),
                    std::ptr::null_mut(),
                )
            };
            if status != 0 {
                break;
            }
            index += 1;

            let subkey_name = OsString::from_wide(&name_buf[..name_len as usize])
                .to_string_lossy()
                .into_owned();
            let wide_sub = to_wide_null(&subkey_name);
            let mut sub_handle: HKEY = std::ptr::null_mut();
            // SAFETY: ouverture en lecture seule et fermeture systématique du handle.
            let open_status =
                unsafe { RegOpenKeyExW(parent, wide_sub.as_ptr(), 0, KEY_READ, &mut sub_handle) };
            if open_status != 0 {
                continue;
            }

            if subkey_name.eq_ignore_ascii_case("NonPackaged") {
                scan_consent_subkeys(sub_handle, apps);
            } else {
                let start = read_reg_qword(sub_handle, "LastUsedTimeStart").unwrap_or(0);
                let stop = read_reg_qword(sub_handle, "LastUsedTimeStop").unwrap_or(1);
                if start > 0
                    && stop == 0
                    && let Some(friendly) = extract_friendly_app_name(&subkey_name)
                {
                    apps.insert(friendly);
                }
            }

            // SAFETY: `sub_handle` provient de `RegOpenKeyExW` réussi.
            unsafe {
                RegCloseKey(sub_handle);
            }
        }
    }

    fn probe_capability_in_use(capability: &str) -> Vec<String> {
        let path = format!(
            "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\{capability}"
        );
        let wide_path = to_wide_null(&path);
        let mut root_key: HKEY = std::ptr::null_mut();
        // SAFETY: lecture seule de la ruche HKCU, fermée après le scan.
        let status = unsafe {
            RegOpenKeyExW(
                HKEY_CURRENT_USER,
                wide_path.as_ptr(),
                0,
                KEY_READ,
                &mut root_key,
            )
        };
        if status != 0 {
            return Vec::new();
        }
        let mut apps = BTreeSet::new();
        scan_consent_subkeys(root_key, &mut apps);
        // SAFETY: `root_key` provient d'un appel `RegOpenKeyExW` réussi.
        unsafe {
            RegCloseKey(root_key);
        }
        apps.into_iter().collect()
    }

    fn get_window_class(hwnd: HWND) -> String {
        let mut buf = [0u16; 128];
        // SAFETY: `hwnd` est vérifié non-nul par l'appelant.
        let len = unsafe { GetClassNameW(hwnd, buf.as_mut_ptr(), buf.len() as i32) };
        if len <= 0 {
            return String::new();
        }
        OsString::from_wide(&buf[..len as usize])
            .to_string_lossy()
            .into_owned()
    }

    fn get_foreground_info() -> (Option<String>, bool) {
        // SAFETY: appels Win32 en lecture seule sur la fenêtre active.
        unsafe {
            let hwnd = GetForegroundWindow();
            if hwnd.is_null() {
                return (None, false);
            }

            let class_name = get_window_class(hwnd);
            let is_desktop_shell = matches!(
                class_name.as_str(),
                "Progman" | "WorkerW" | "Shell_TrayWnd" | "Shell_SecondaryTrayWnd"
            );

            let mut pid: u32 = 0;
            GetWindowThreadProcessId(hwnd, &mut pid);
            let process_name = if pid != 0 {
                let proc_handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid);
                if !proc_handle.is_null() {
                    let mut path_buf = [0u16; 1024];
                    let mut size = path_buf.len() as u32;
                    let ok = QueryFullProcessImageNameW(
                        proc_handle,
                        0,
                        path_buf.as_mut_ptr(),
                        &mut size,
                    );
                    CloseHandle(proc_handle);
                    if ok != 0 && size > 0 {
                        let full = OsString::from_wide(&path_buf[..size as usize])
                            .to_string_lossy()
                            .into_owned();
                        extract_friendly_app_name(&full)
                    } else {
                        None
                    }
                } else {
                    None
                }
            } else {
                None
            };

            if is_desktop_shell {
                return (process_name, false);
            }

            let mut win_rect = RECT {
                left: 0,
                top: 0,
                right: 0,
                bottom: 0,
            };
            if GetWindowRect(hwnd, &mut win_rect) == 0 {
                return (process_name, false);
            }

            let monitor = MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST);
            if monitor.is_null() {
                return (process_name, false);
            }
            let mut mon_info = MONITORINFO {
                cbSize: std::mem::size_of::<MONITORINFO>() as u32,
                rcMonitor: RECT {
                    left: 0,
                    top: 0,
                    right: 0,
                    bottom: 0,
                },
                rcWork: RECT {
                    left: 0,
                    top: 0,
                    right: 0,
                    bottom: 0,
                },
                dwFlags: 0,
            };
            if GetMonitorInfoW(monitor, &mut mon_info) == 0 {
                return (process_name, false);
            }

            let mon = mon_info.rcMonitor;
            let covers_monitor = win_rect.left <= mon.left
                && win_rect.top <= mon.top
                && win_rect.right >= mon.right
                && win_rect.bottom >= mon.bottom;

            (process_name, covers_monitor)
        }
    }

    pub fn collect_snapshot(idle_threshold_minutes: u32) -> PcContextSnapshot {
        let session_locked = is_session_locked();
        let idle_seconds = get_idle_seconds();
        let is_idle = idle_seconds >= u64::from(idle_threshold_minutes) * 60;

        let mic_apps = probe_capability_in_use("microphone");
        let cam_apps = probe_capability_in_use("webcam");
        let mic_in_use = !mic_apps.is_empty();
        let camera_in_use = !cam_apps.is_empty();
        let on_air = mic_in_use || camera_in_use;

        let mut combined_apps = BTreeSet::new();
        for app in mic_apps.into_iter().chain(cam_apps) {
            combined_apps.insert(app);
        }

        let (foreground_process, is_fullscreen) = if session_locked {
            (None, false)
        } else {
            get_foreground_info()
        };

        PcContextSnapshot {
            supported: true,
            session_locked,
            idle_seconds,
            is_idle,
            mic_in_use,
            camera_in_use,
            on_air,
            on_air_apps: combined_apps.into_iter().collect(),
            is_fullscreen,
            foreground_process,
            idle_threshold_minutes,
        }
    }
}

#[cfg(not(windows))]
mod win_probe {
    use super::PcContextSnapshot;

    pub fn collect_snapshot(idle_threshold_minutes: u32) -> PcContextSnapshot {
        PcContextSnapshot {
            supported: false,
            idle_threshold_minutes,
            ..PcContextSnapshot::default()
        }
    }
}

/// Démarre la surveillance contextuelle Windows en arrière-plan.
pub fn setup_pc_context(app: &tauri::App) -> tauri::Result<()> {
    let handle = app.handle();
    let cfg = load_current_config(handle);
    let initial_minutes = cfg.pc_context.idle_threshold_minutes;
    let state = PcContextState::new(if initial_minutes == 0 {
        DEFAULT_IDLE_THRESHOLD_MINUTES
    } else {
        initial_minutes
    });
    let stop_flag = Arc::clone(&state.stop_flag);
    app.manage(state);

    let app_handle = handle.clone();
    std::thread::Builder::new()
        .name("aether-pc-context".to_string())
        .spawn(move || {
            let initial_threshold = app_handle
                .try_state::<PcContextState>()
                .map(|s| s.idle_threshold_minutes())
                .unwrap_or(DEFAULT_IDLE_THRESHOLD_MINUTES);
            let mut previous = win_probe::collect_snapshot(initial_threshold);
            if let Some(state) = app_handle.try_state::<PcContextState>()
                && let Ok(mut guard) = state.latest.lock()
            {
                *guard = previous.clone();
            }
            let _ = app_handle.emit(PC_CONTEXT_SNAPSHOT_EVENT, &previous);

            while !stop_flag.load(Ordering::Relaxed) {
                std::thread::sleep(Duration::from_millis(POLL_INTERVAL_MS));
                if stop_flag.load(Ordering::Relaxed) {
                    break;
                }

                let threshold = app_handle
                    .try_state::<PcContextState>()
                    .map(|s| s.idle_threshold_minutes())
                    .unwrap_or(DEFAULT_IDLE_THRESHOLD_MINUTES);

                let current = win_probe::collect_snapshot(threshold);
                let transitions = compute_context_transitions(&previous, &current);
                let ui_changed = has_meaningful_ui_change(&previous, &current);

                if let Some(state) = app_handle.try_state::<PcContextState>()
                    && let Ok(mut guard) = state.latest.lock()
                {
                    *guard = current.clone();
                }

                if ui_changed || !transitions.is_empty() {
                    let _ = app_handle.emit(PC_CONTEXT_SNAPSHOT_EVENT, &current);
                }

                for payload in transitions {
                    let _ = app_handle.emit(PC_CONTEXT_TRANSITION_EVENT, payload);
                }

                previous = current;
            }
        })
        .map_err(|e| {
            std::io::Error::other(format!("Impossible de démarrer le thread PC context : {e}"))
        })?;

    Ok(())
}

pub fn sync_idle_threshold(app: &AppHandle, minutes: u32) {
    if let Some(state) = app.try_state::<PcContextState>() {
        state.set_idle_threshold_minutes(minutes);
    }
}

pub fn stop_pc_context(app: &AppHandle) {
    if let Some(state) = app.try_state::<PcContextState>() {
        state.stop();
    }
}

#[tauri::command]
pub fn get_pc_context_snapshot(app: AppHandle) -> PcContextSnapshot {
    app.try_state::<PcContextState>()
        .map(|s| s.snapshot())
        .unwrap_or_default()
}

#[tauri::command]
pub fn set_pc_context_idle_threshold(app: AppHandle, minutes: u32) -> u32 {
    if let Some(state) = app.try_state::<PcContextState>() {
        let clamped = state.set_idle_threshold_minutes(minutes);
        let snap = state.snapshot();
        let _ = app.emit(PC_CONTEXT_SNAPSHOT_EVENT, snap);
        return clamped;
    }
    clamp_idle_minutes(minutes)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extract_friendly_app_name_handles_paths_and_consent_store_keys() {
        assert_eq!(
            extract_friendly_app_name("C:\\Users\\kirua\\AppData\\Local\\Programs\\Code.exe"),
            Some("Code.exe".to_string())
        );
        assert_eq!(
            extract_friendly_app_name("C:#Program Files#Discord#Discord.exe"),
            Some("Discord.exe".to_string())
        );
        assert_eq!(
            extract_friendly_app_name("MSTeams_8wekyb3d8bbwe"),
            Some("MSTeams".to_string())
        );
        assert_eq!(extract_friendly_app_name(""), None);
    }

    #[test]
    fn compute_transitions_emits_lock_on_air_idle_fullscreen_and_app_events() {
        let prev = PcContextSnapshot {
            supported: true,
            session_locked: false,
            idle_seconds: 10,
            is_idle: false,
            mic_in_use: false,
            camera_in_use: false,
            on_air: false,
            on_air_apps: vec![],
            is_fullscreen: false,
            foreground_process: Some("Code.exe".to_string()),
            idle_threshold_minutes: 5,
        };
        let next = PcContextSnapshot {
            supported: true,
            session_locked: true,
            idle_seconds: 310,
            is_idle: true,
            mic_in_use: true,
            camera_in_use: false,
            on_air: true,
            on_air_apps: vec!["Discord.exe".to_string()],
            is_fullscreen: true,
            foreground_process: Some("vlc.exe".to_string()),
            idle_threshold_minutes: 5,
        };

        let events: Vec<String> = compute_context_transitions(&prev, &next)
            .into_iter()
            .map(|e| e.event)
            .collect();
        assert_eq!(
            events,
            vec![
                "session_locked",
                "idle_start",
                "on_air_start",
                "fullscreen_start",
                "app_changed"
            ]
        );

        let reverse_events: Vec<String> = compute_context_transitions(&next, &prev)
            .into_iter()
            .map(|e| e.event)
            .collect();
        assert_eq!(
            reverse_events,
            vec![
                "session_unlocked",
                "idle_end",
                "on_air_end",
                "fullscreen_end",
                "app_changed"
            ]
        );
    }

    #[test]
    fn clamp_idle_minutes_respects_bounds() {
        assert_eq!(clamp_idle_minutes(0), 1);
        assert_eq!(clamp_idle_minutes(15), 15);
        assert_eq!(clamp_idle_minutes(999), 240);
    }
}
