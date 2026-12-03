use serde::{Deserialize, Serialize};
use std::io::Write;
use std::net::{IpAddr, Ipv4Addr, SocketAddr, TcpStream, UdpSocket};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};

const SAMPLE_WIDTH: usize = 64;
const SAMPLE_HEIGHT: usize = 36;
const GOVEE_LAN_PORT: u16 = 4003;
const YEELIGHT_LAN_PORT: u16 = 55443;
const MAX_LAN_TARGETS: usize = 16;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LanLightTarget {
    pub id: String,
    pub name: String,
    /// "govee_lan" (UDP 4003) ou "yeelight_tcp" (TCP 55443)
    pub protocol: String,
    pub ip: String,
    /// "all" | "left" | "top" | "right"
    pub zone: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AmbilightStartConfig {
    /// "screen" | "screen_zones" | "audio_pulse"
    pub mode: String,
    /// Fréquence de capture (5..=20 FPS)
    pub fps: u8,
    /// Lissage exponentiel en % (0 = instantané, 85 = très doux)
    pub smoothing_percent: u8,
    /// Luminosité maximale en % (10..=100)
    pub max_brightness_percent: u8,
    /// Boost de saturation en % (100..=180)
    pub saturation_boost_percent: u8,
    #[serde(default)]
    pub lan_targets: Vec<LanLightTarget>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AmbilightFrame {
    pub overall: [u8; 3],
    pub left: [u8; 3],
    pub top: [u8; 3],
    pub right: [u8; 3],
    pub brightness_percent: u8,
    pub energy_level: u8,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AmbilightStatus {
    pub running: bool,
    pub mode: String,
    pub fps: u8,
    pub lan_targets_count: usize,
    pub last_frame: Option<AmbilightFrame>,
}

pub struct AmbilightState {
    running: Arc<AtomicBool>,
    inner: Mutex<AmbilightInner>,
}

struct AmbilightInner {
    mode: String,
    fps: u8,
    lan_targets_count: usize,
    last_frame: Option<AmbilightFrame>,
}

impl Default for AmbilightState {
    fn default() -> Self {
        Self {
            running: Arc::new(AtomicBool::new(false)),
            inner: Mutex::new(AmbilightInner {
                mode: "screen".to_string(),
                fps: 12,
                lan_targets_count: 0,
                last_frame: None,
            }),
        }
    }
}

pub fn validate_lan_target_ip(raw_ip: &str) -> Result<Ipv4Addr, String> {
    let parsed: IpAddr = raw_ip
        .trim()
        .parse()
        .map_err(|_| format!("Adresse IP invalide : '{raw_ip}'."))?;

    match parsed {
        IpAddr::V4(v4) => {
            if v4.is_private() || v4.is_link_local() {
                Ok(v4)
            } else {
                Err(format!(
                    "Adresse IP non locale refusée par sécurité : '{raw_ip}' (seules les IP privées LAN 192.168.x.x / 10.x.x.x / 172.16-31.x.x sont autorisées)."
                ))
            }
        }
        IpAddr::V6(_) => Err("Seules les adresses IPv4 locales sont prises en charge.".to_string()),
    }
}

pub fn validate_ambilight_config(cfg: &AmbilightStartConfig) -> Result<(), String> {
    if !matches!(cfg.mode.as_str(), "screen" | "screen_zones" | "audio_pulse") {
        return Err(format!("Mode Ambilight inconnu : '{}'.", cfg.mode));
    }
    if !(5..=20).contains(&cfg.fps) {
        return Err(format!(
            "Fréquence Ambilight hors limites : {} FPS (attendu : 5 à 20).",
            cfg.fps
        ));
    }
    if cfg.smoothing_percent > 90 {
        return Err("Lissage hors limites (0 à 90 %).".to_string());
    }
    if !(10..=100).contains(&cfg.max_brightness_percent) {
        return Err("Luminosité maximale hors limites (10 à 100 %).".to_string());
    }
    if !(100..=180).contains(&cfg.saturation_boost_percent) {
        return Err("Boost de saturation hors limites (100 à 180 %).".to_string());
    }
    if cfg.lan_targets.len() > MAX_LAN_TARGETS {
        return Err(format!(
            "Trop de cibles LAN ({}, maximum : {MAX_LAN_TARGETS}).",
            cfg.lan_targets.len()
        ));
    }
    for target in &cfg.lan_targets {
        if !matches!(target.protocol.as_str(), "govee_lan" | "yeelight_tcp") {
            return Err(format!(
                "Protocole LAN inconnu '{}' pour '{}'.",
                target.protocol, target.name
            ));
        }
        if !matches!(target.zone.as_str(), "all" | "left" | "top" | "right") {
            return Err(format!(
                "Zone Ambilight inconnue '{}' pour '{}'.",
                target.zone, target.name
            ));
        }
        validate_lan_target_ip(&target.ip)?;
    }
    Ok(())
}

pub fn boost_saturation(rgb: [u8; 3], boost_percent: u8) -> [u8; 3] {
    if boost_percent <= 100 {
        return rgb;
    }
    let factor = f32::from(boost_percent) / 100.0;
    let r = f32::from(rgb[0]);
    let g = f32::from(rgb[1]);
    let b = f32::from(rgb[2]);
    let avg = (r + g + b) / 3.0;
    let clamp = |v: f32| v.clamp(0.0, 255.0).round() as u8;
    [
        clamp(avg + (r - avg) * factor),
        clamp(avg + (g - avg) * factor),
        clamp(avg + (b - avg) * factor),
    ]
}

pub fn smooth_rgb(prev: [u8; 3], next: [u8; 3], smoothing_percent: u8) -> [u8; 3] {
    let keep = f32::from(smoothing_percent.min(90)) / 100.0;
    let take = 1.0 - keep;
    let mix = |a: u8, b: u8| (f32::from(a) * keep + f32::from(b) * take).round() as u8;
    [
        mix(prev[0], next[0]),
        mix(prev[1], next[1]),
        mix(prev[2], next[2]),
    ]
}

/// Calcule les couleurs dominantes (globale + zones gauche/haut/droite) depuis
/// un buffer BGRA (width x height, 4 octets/pixel) en pondérant par saturation
/// afin d'éviter qu'un fond gris ou noir n'éteigne l'ambiance.
pub fn analyze_bgra_frame(
    bgra: &[u8],
    width: usize,
    height: usize,
    saturation_boost_percent: u8,
    max_brightness_percent: u8,
) -> AmbilightFrame {
    let mut acc_all = [0.0f64; 4]; // r, g, b, weight
    let mut acc_left = [0.0f64; 4];
    let mut acc_top = [0.0f64; 4];
    let mut acc_right = [0.0f64; 4];
    let mut luma_sum = 0.0f64;
    let mut pixel_count = 0usize;

    let left_limit = width / 3;
    let right_start = (width * 2) / 3;
    let top_limit = height / 3;

    for y in 0..height {
        for x in 0..width {
            let idx = (y * width + x) * 4;
            if idx + 2 >= bgra.len() {
                break;
            }
            let b = f64::from(bgra[idx]);
            let g = f64::from(bgra[idx + 1]);
            let r = f64::from(bgra[idx + 2]);

            let max_c = r.max(g).max(b);
            let min_c = r.min(g).min(b);
            let sat = if max_c > 1.0 {
                (max_c - min_c) / max_c
            } else {
                0.0
            };
            let luma = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255.0;
            luma_sum += luma;
            pixel_count += 1;

            // Pondération favorisant les couleurs vives tout en gardant un poids de base.
            let weight = 0.15 + sat * 2.5 + luma * 0.35;

            let push = |acc: &mut [f64; 4]| {
                acc[0] += r * weight;
                acc[1] += g * weight;
                acc[2] += b * weight;
                acc[3] += weight;
            };

            push(&mut acc_all);
            if x < left_limit {
                push(&mut acc_left);
            }
            if y < top_limit {
                push(&mut acc_top);
            }
            if x >= right_start {
                push(&mut acc_right);
            }
        }
    }

    let resolve = |acc: [f64; 4]| -> [u8; 3] {
        if acc[3] <= 0.0 {
            return [24, 32, 48];
        }
        let raw = [
            (acc[0] / acc[3]).clamp(0.0, 255.0).round() as u8,
            (acc[1] / acc[3]).clamp(0.0, 255.0).round() as u8,
            (acc[2] / acc[3]).clamp(0.0, 255.0).round() as u8,
        ];
        boost_saturation(raw, saturation_boost_percent)
    };

    let avg_luma = if pixel_count > 0 {
        luma_sum / (pixel_count as f64)
    } else {
        0.5
    };
    let brightness = (f64::from(max_brightness_percent) * (0.3 + 0.7 * avg_luma))
        .clamp(10.0, f64::from(max_brightness_percent))
        .round() as u8;
    let energy_level = (avg_luma * 100.0).clamp(0.0, 100.0).round() as u8;

    AmbilightFrame {
        overall: resolve(acc_all),
        left: resolve(acc_left),
        top: resolve(acc_top),
        right: resolve(acc_right),
        brightness_percent: brightness,
        energy_level,
    }
}

pub fn build_govee_lan_color_payload(rgb: [u8; 3]) -> String {
    format!(
        r#"{{"msg":{{"cmd":"colorwc","data":{{"color":{{"r":{},"g":{},"b":{}}},"colorTemInKelvin":0}}}}}}"#,
        rgb[0], rgb[1], rgb[2]
    )
}

pub fn build_govee_lan_brightness_payload(brightness_percent: u8) -> String {
    let clamped = brightness_percent.clamp(1, 100);
    format!(r#"{{"msg":{{"cmd":"brightness","data":{{"value":{clamped}}}}}}}"#)
}

pub fn build_yeelight_rgb_payload(rgb: [u8; 3]) -> String {
    let packed: u32 = (u32::from(rgb[0]) << 16) | (u32::from(rgb[1]) << 8) | u32::from(rgb[2]);
    format!(r#"{{"id":1,"method":"set_rgb","params":[{packed},"smooth",120]}}"#) + "\r\n"
}

fn dispatch_lan_targets(
    udp: Option<&UdpSocket>,
    targets: &[(LanLightTarget, Ipv4Addr)],
    frame: &AmbilightFrame,
) {
    for (target, ip) in targets {
        let rgb = match target.zone.as_str() {
            "left" => frame.left,
            "top" => frame.top,
            "right" => frame.right,
            _ => frame.overall,
        };

        if target.protocol == "govee_lan" {
            if let Some(sock) = udp {
                let addr = SocketAddr::new(IpAddr::V4(*ip), GOVEE_LAN_PORT);
                let color_cmd = build_govee_lan_color_payload(rgb);
                let _ = sock.send_to(color_cmd.as_bytes(), addr);
                let bright_cmd = build_govee_lan_brightness_payload(frame.brightness_percent);
                let _ = sock.send_to(bright_cmd.as_bytes(), addr);
            }
        } else if target.protocol == "yeelight_tcp" {
            let addr = SocketAddr::new(IpAddr::V4(*ip), YEELIGHT_LAN_PORT);
            if let Ok(mut stream) = TcpStream::connect_timeout(&addr, Duration::from_millis(80)) {
                let _ = stream.set_write_timeout(Some(Duration::from_millis(80)));
                let payload = build_yeelight_rgb_payload(rgb);
                let _ = stream.write_all(payload.as_bytes());
            }
        }
    }
}

#[cfg(windows)]
fn capture_primary_screen_bgra() -> Option<Vec<u8>> {
    use windows_sys::Win32::Graphics::Gdi::{
        BI_RGB, BITMAPINFO, BITMAPINFOHEADER, CreateCompatibleBitmap, CreateCompatibleDC,
        DIB_RGB_COLORS, DeleteDC, DeleteObject, GetDC, GetDIBits, HALFTONE, ReleaseDC, SRCCOPY,
        SelectObject, SetStretchBltMode, StretchBlt,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{GetSystemMetrics, SM_CXSCREEN, SM_CYSCREEN};

    unsafe {
        let screen_w = GetSystemMetrics(SM_CXSCREEN);
        let screen_h = GetSystemMetrics(SM_CYSCREEN);
        if screen_w <= 0 || screen_h <= 0 {
            return None;
        }

        let hdc_screen = GetDC(std::ptr::null_mut());
        if hdc_screen.is_null() {
            return None;
        }

        let hdc_mem = CreateCompatibleDC(hdc_screen);
        if hdc_mem.is_null() {
            ReleaseDC(std::ptr::null_mut(), hdc_screen);
            return None;
        }

        let hbm = CreateCompatibleBitmap(hdc_screen, SAMPLE_WIDTH as i32, SAMPLE_HEIGHT as i32);
        if hbm.is_null() {
            DeleteDC(hdc_mem);
            ReleaseDC(std::ptr::null_mut(), hdc_screen);
            return None;
        }

        let old_obj = SelectObject(hdc_mem, hbm);
        SetStretchBltMode(hdc_mem, HALFTONE);
        let blt_ok = StretchBlt(
            hdc_mem,
            0,
            0,
            SAMPLE_WIDTH as i32,
            SAMPLE_HEIGHT as i32,
            hdc_screen,
            0,
            0,
            screen_w,
            screen_h,
            SRCCOPY,
        );

        let mut buffer = vec![0u8; SAMPLE_WIDTH * SAMPLE_HEIGHT * 4];
        let mut bmi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: SAMPLE_WIDTH as i32,
                biHeight: -(SAMPLE_HEIGHT as i32), // top-down DIB
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB,
                biSizeImage: 0,
                biXPelsPerMeter: 0,
                biYPelsPerMeter: 0,
                biClrUsed: 0,
                biClrImportant: 0,
            },
            bmiColors: [std::mem::zeroed(); 1],
        };

        let copied = if blt_ok != 0 {
            GetDIBits(
                hdc_mem,
                hbm,
                0,
                SAMPLE_HEIGHT as u32,
                buffer.as_mut_ptr().cast(),
                &mut bmi,
                DIB_RGB_COLORS,
            )
        } else {
            0
        };

        SelectObject(hdc_mem, old_obj);
        DeleteObject(hbm);
        DeleteDC(hdc_mem);
        ReleaseDC(std::ptr::null_mut(), hdc_screen);

        if copied > 0 { Some(buffer) } else { None }
    }
}

#[cfg(not(windows))]
fn capture_primary_screen_bgra() -> Option<Vec<u8>> {
    None
}

fn generate_audio_pulse_frame(tick: u64, max_brightness_percent: u8) -> AmbilightFrame {
    let phase = (tick as f64) * 0.14;
    let r = (128.0 + 120.0 * phase.sin()).clamp(0.0, 255.0) as u8;
    let g = (128.0 + 120.0 * (phase + 2.1).sin()).clamp(0.0, 255.0) as u8;
    let b = (128.0 + 120.0 * (phase + 4.2).sin()).clamp(0.0, 255.0) as u8;
    let energy = (50.0 + 45.0 * (phase * 1.7).sin()).clamp(15.0, 100.0) as u8;
    let brightness = ((u16::from(max_brightness_percent) * u16::from(energy)) / 100)
        .clamp(15, u16::from(max_brightness_percent)) as u8;

    AmbilightFrame {
        overall: [r, g, b],
        left: [r, g / 2, b],
        top: [r / 2, g, b],
        right: [b, r / 2, g],
        brightness_percent: brightness,
        energy_level: energy,
    }
}

pub fn stop_ambilight_internal(app: &AppHandle) {
    if let Some(state) = app.try_state::<AmbilightState>() {
        state.running.store(false, Ordering::SeqCst);
    }
}

#[tauri::command]
pub fn get_ambilight_status(app: AppHandle) -> AmbilightStatus {
    let state = app.state::<AmbilightState>();
    let running = state.running.load(Ordering::SeqCst);
    let guard = state.inner.lock().unwrap_or_else(|e| e.into_inner());
    AmbilightStatus {
        running,
        mode: guard.mode.clone(),
        fps: guard.fps,
        lan_targets_count: guard.lan_targets_count,
        last_frame: guard.last_frame,
    }
}

#[tauri::command]
pub fn start_ambilight(
    app: AppHandle,
    config: AmbilightStartConfig,
) -> Result<AmbilightStatus, String> {
    validate_ambilight_config(&config)?;

    let resolved_targets: Vec<(LanLightTarget, Ipv4Addr)> = config
        .lan_targets
        .iter()
        .map(|t| Ok((t.clone(), validate_lan_target_ip(&t.ip)?)))
        .collect::<Result<Vec<_>, String>>()?;

    let state = app.state::<AmbilightState>();
    // Arrête une éventuelle boucle précédente avant d'en démarrer une nouvelle.
    state.running.store(false, Ordering::SeqCst);
    std::thread::sleep(Duration::from_millis(60));

    let running_flag = Arc::clone(&state.running);
    running_flag.store(true, Ordering::SeqCst);
    {
        let mut guard = state.inner.lock().unwrap_or_else(|e| e.into_inner());
        guard.mode = config.mode.clone();
        guard.fps = config.fps;
        guard.lan_targets_count = resolved_targets.len();
    }

    let app_clone = app.clone();
    let cfg_clone = config.clone();

    std::thread::spawn(move || {
        let udp = UdpSocket::bind("0.0.0.0:0").ok();
        let interval = Duration::from_millis((1000 / u64::from(cfg_clone.fps)).max(45));
        let mut prev_frame: Option<AmbilightFrame> = None;
        let mut tick: u64 = 0;

        while running_flag.load(Ordering::SeqCst) {
            tick = tick.wrapping_add(1);
            let raw_frame = if cfg_clone.mode == "audio_pulse" {
                generate_audio_pulse_frame(tick, cfg_clone.max_brightness_percent)
            } else if let Some(bgra) = capture_primary_screen_bgra() {
                analyze_bgra_frame(
                    &bgra,
                    SAMPLE_WIDTH,
                    SAMPLE_HEIGHT,
                    cfg_clone.saturation_boost_percent,
                    cfg_clone.max_brightness_percent,
                )
            } else {
                generate_audio_pulse_frame(tick, cfg_clone.max_brightness_percent)
            };

            let smoothed = if let Some(prev) = prev_frame {
                AmbilightFrame {
                    overall: smooth_rgb(
                        prev.overall,
                        raw_frame.overall,
                        cfg_clone.smoothing_percent,
                    ),
                    left: smooth_rgb(prev.left, raw_frame.left, cfg_clone.smoothing_percent),
                    top: smooth_rgb(prev.top, raw_frame.top, cfg_clone.smoothing_percent),
                    right: smooth_rgb(prev.right, raw_frame.right, cfg_clone.smoothing_percent),
                    brightness_percent: raw_frame.brightness_percent,
                    energy_level: raw_frame.energy_level,
                }
            } else {
                raw_frame
            };
            prev_frame = Some(smoothed);

            if !resolved_targets.is_empty() {
                dispatch_lan_targets(udp.as_ref(), &resolved_targets, &smoothed);
            }

            if let Some(st) = app_clone.try_state::<AmbilightState>() {
                let mut guard = st.inner.lock().unwrap_or_else(|e| e.into_inner());
                guard.last_frame = Some(smoothed);
            }

            let _ = app_clone.emit("aether:ambilight-frame", smoothed);
            std::thread::sleep(interval);
        }
    });

    Ok(get_ambilight_status(app))
}

#[tauri::command]
pub fn stop_ambilight(app: AppHandle) -> AmbilightStatus {
    stop_ambilight_internal(&app);
    get_ambilight_status(app)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validate_lan_target_ip_accepts_private_and_rejects_public() {
        assert!(validate_lan_target_ip("192.168.1.42").is_ok());
        assert!(validate_lan_target_ip("10.0.0.15").is_ok());
        assert!(validate_lan_target_ip("172.16.5.2").is_ok());

        assert!(validate_lan_target_ip("8.8.8.8").is_err());
        assert!(validate_lan_target_ip("1.1.1.1").is_err());
        assert!(validate_lan_target_ip("not-an-ip").is_err());
    }

    #[test]
    fn analyze_bgra_frame_extracts_distinct_left_and_right_zone_colors() {
        let w = 6usize;
        let h = 3usize;
        let mut bgra = vec![0u8; w * h * 4];
        for y in 0..h {
            for x in 0..w {
                let idx = (y * w + x) * 4;
                if x < 2 {
                    // Rouge vif à gauche (BGRA: B=0, G=0, R=255)
                    bgra[idx] = 0;
                    bgra[idx + 1] = 0;
                    bgra[idx + 2] = 255;
                } else if x >= 4 {
                    // Bleu vif à droite (BGRA: B=255, G=0, R=0)
                    bgra[idx] = 255;
                    bgra[idx + 1] = 0;
                    bgra[idx + 2] = 0;
                } else {
                    // Vert au centre
                    bgra[idx] = 0;
                    bgra[idx + 1] = 255;
                    bgra[idx + 2] = 0;
                }
                bgra[idx + 3] = 255;
            }
        }

        let frame = analyze_bgra_frame(&bgra, w, h, 100, 100);
        assert!(frame.left[0] > 240 && frame.left[2] < 15);
        assert!(frame.right[2] > 240 && frame.right[0] < 15);
    }

    #[test]
    fn lan_protocol_payloads_and_smoothing_match_expected_format() {
        let govee = build_govee_lan_color_payload([255, 128, 32]);
        assert!(govee.contains(r#""cmd":"colorwc""#));
        assert!(govee.contains(r#""r":255,"g":128,"b":32"#));

        let yeelight = build_yeelight_rgb_payload([255, 0, 16]);
        assert!(yeelight.contains(r#""method":"set_rgb""#));
        assert!(yeelight.ends_with("\r\n"));

        let smoothed = smooth_rgb([0, 0, 0], [100, 200, 50], 50);
        assert_eq!(smoothed, [50, 100, 25]);
    }
}
