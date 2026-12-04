use serde::{Deserialize, Serialize};
use std::io::{Read, Write};
use std::net::{IpAddr, SocketAddr, TcpStream, ToSocketAddrs};
use std::time::{Duration, Instant};

const MQTT_CONNECT_TIMEOUT: Duration = Duration::from_secs(2);
const MQTT_IO_TIMEOUT: Duration = Duration::from_secs(2);

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MqttProbeResult {
    pub host: String,
    pub port: u16,
    /// "anonymous_allowed" | "auth_required" | "unreachable" | "protocol_error"
    pub status: String,
    pub return_code: Option<u8>,
    pub latency_ms: Option<u64>,
    pub message: String,
}

/// Valide que l'hôte cible de la sonde MQTT est strictement local (loopback ou réseau privé LAN).
/// Empêche toute utilisation de la sonde comme vecteur SSRF vers des adresses publiques.
pub fn validate_mqtt_probe_host(raw_host: &str) -> Result<String, String> {
    let trimmed = raw_host.trim();
    if trimmed.is_empty() {
        return Err("L'adresse du broker MQTT est requise.".to_string());
    }

    if trimmed.eq_ignore_ascii_case("localhost") {
        return Ok("127.0.0.1".to_string());
    }

    let cleaned = trimmed
        .strip_prefix('[')
        .and_then(|s| s.strip_suffix(']'))
        .unwrap_or(trimmed);

    let parsed: IpAddr = cleaned.parse().map_err(|_| {
        format!(
            "Hôte MQTT refusé ('{trimmed}') : utilisez 'localhost' ou une adresse IP locale privée."
        )
    })?;

    match parsed {
        IpAddr::V4(v4) => {
            if v4.is_loopback() || v4.is_private() || v4.is_link_local() {
                Ok(v4.to_string())
            } else {
                Err(format!(
                    "Adresse IPv4 publique refusée ('{v4}') : la sonde Watchtower est limitée au réseau local."
                ))
            }
        }
        IpAddr::V6(v6) => {
            if v6.is_loopback() {
                Ok(v6.to_string())
            } else {
                Err(format!(
                    "Adresse IPv6 non loopback refusée ('{v6}') : utilisez une IPv4 locale ou ::1."
                ))
            }
        }
    }
}

/// Construit un paquet MQTT 3.1.1 CONNECT minimal en session propre sans identifiants.
pub fn build_mqtt_connect_packet() -> Vec<u8> {
    let client_id = b"aether-watchtower";
    // Variable header : Protocol Name ("MQTT") [6] + Protocol Level (4) [1]
    //                   + Connect Flags (0x02 = Clean Session) [1] + Keep Alive (5s) [2] = 10 octets
    // Payload : Client ID length [2] + client_id bytes
    let remaining_len = 10 + 2 + client_id.len();
    let mut packet = Vec::with_capacity(2 + remaining_len);

    // Fixed header : CONNECT (0x10) + Remaining Length (< 128)
    packet.push(0x10);
    packet.push(remaining_len as u8);

    // Protocol Name "MQTT"
    packet.extend_from_slice(&[0x00, 0x04, b'M', b'Q', b'T', b'T']);
    // Protocol Level 4 (MQTT 3.1.1)
    packet.push(0x04);
    // Connect Flags : Clean Session uniquement (aucun username/password)
    packet.push(0x02);
    // Keep Alive : 5 secondes
    packet.extend_from_slice(&[0x00, 0x05]);

    // Payload : Client Identifier
    packet.extend_from_slice(&(client_id.len() as u16).to_be_bytes());
    packet.extend_from_slice(client_id);

    packet
}

/// Parse un paquet MQTT 3.1.1 CONNACK (4 octets : 0x20 0x02 <ack_flags> <return_code>).
pub fn parse_mqtt_connack(bytes: &[u8]) -> Result<u8, String> {
    if bytes.len() < 4 {
        return Err("Réponse MQTT CONNACK incomplète.".to_string());
    }
    if bytes[0] != 0x20 || bytes[1] != 0x02 {
        return Err(format!(
            "En-tête MQTT CONNACK invalide (0x{:02X} 0x{:02X}).",
            bytes[0], bytes[1]
        ));
    }
    Ok(bytes[3])
}

fn probe_mqtt_blocking(host: String, port: u16) -> MqttProbeResult {
    let addr_str = if host.contains(':') {
        format!("[{host}]:{port}")
    } else {
        format!("{host}:{port}")
    };

    let sock_addr: SocketAddr = match addr_str.to_socket_addrs().ok().and_then(|mut it| it.next()) {
        Some(addr) => addr,
        None => {
            return MqttProbeResult {
                host,
                port,
                status: "unreachable".to_string(),
                return_code: None,
                latency_ms: None,
                message: format!("Impossible de résoudre l'adresse {addr_str}."),
            };
        }
    };

    let started = Instant::now();
    let mut stream = match TcpStream::connect_timeout(&sock_addr, MQTT_CONNECT_TIMEOUT) {
        Ok(s) => s,
        Err(err) => {
            let message = format!("Aucun broker MQTT joignable sur {host}:{port} ({err}).");
            return MqttProbeResult {
                host,
                port,
                status: "unreachable".to_string(),
                return_code: None,
                latency_ms: None,
                message,
            };
        }
    };

    let _ = stream.set_read_timeout(Some(MQTT_IO_TIMEOUT));
    let _ = stream.set_write_timeout(Some(MQTT_IO_TIMEOUT));

    let connect_packet = build_mqtt_connect_packet();
    if let Err(err) = stream.write_all(&connect_packet) {
        return MqttProbeResult {
            host,
            port,
            status: "protocol_error".to_string(),
            return_code: None,
            latency_ms: None,
            message: format!("Échec d'envoi du paquet CONNECT MQTT : {err}"),
        };
    }

    let mut connack = [0u8; 4];
    if let Err(err) = stream.read_exact(&mut connack) {
        let message =
            format!("Le service sur {host}:{port} n'a pas renvoyé de CONNACK MQTT valide ({err}).");
        return MqttProbeResult {
            host,
            port,
            status: "protocol_error".to_string(),
            return_code: None,
            latency_ms: Some(started.elapsed().as_millis() as u64),
            message,
        };
    }

    let latency_ms = started.elapsed().as_millis() as u64;
    // Envoyer un DISCONNECT propre si la connexion a été acceptée
    let _ = stream.write_all(&[0xE0, 0x00]);

    match parse_mqtt_connack(&connack) {
        Ok(0x00) => {
            let message = format!(
                "ALERTE : le broker MQTT {host}:{port} accepte les connexions anonymes sans mot de passe (CONNACK 0x00)."
            );
            MqttProbeResult {
                host,
                port,
                status: "anonymous_allowed".to_string(),
                return_code: Some(0x00),
                latency_ms: Some(latency_ms),
                message,
            }
        }
        Ok(code @ (0x04 | 0x05)) => {
            let message = format!(
                "Sécurisé : le broker MQTT {host}:{port} refuse les connexions anonymes (code retour 0x{code:02X})."
            );
            MqttProbeResult {
                host,
                port,
                status: "auth_required".to_string(),
                return_code: Some(code),
                latency_ms: Some(latency_ms),
                message,
            }
        }
        Ok(code) => {
            let message = format!(
                "Le broker MQTT {host}:{port} a répondu avec un code inattendu (0x{code:02X})."
            );
            MqttProbeResult {
                host,
                port,
                status: "protocol_error".to_string(),
                return_code: Some(code),
                latency_ms: Some(latency_ms),
                message,
            }
        }
        Err(reason) => MqttProbeResult {
            host,
            port,
            status: "protocol_error".to_string(),
            return_code: None,
            latency_ms: Some(latency_ms),
            message: reason,
        },
    }
}

#[tauri::command]
pub async fn probe_mqtt_anonymous(host: String, port: u16) -> Result<MqttProbeResult, String> {
    if port == 0 {
        return Err("Le port MQTT doit être compris entre 1 et 65535.".to_string());
    }
    let validated_host = validate_mqtt_probe_host(&host)?;
    tauri::async_runtime::spawn_blocking(move || probe_mqtt_blocking(validated_host, port))
        .await
        .map_err(|e| format!("Erreur d'exécution de la sonde MQTT : {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validate_mqtt_host_allows_loopback_and_private_ips() {
        assert_eq!(validate_mqtt_probe_host("localhost").unwrap(), "127.0.0.1");
        assert_eq!(validate_mqtt_probe_host("127.0.0.1").unwrap(), "127.0.0.1");
        assert_eq!(validate_mqtt_probe_host("::1").unwrap(), "::1");
        assert_eq!(
            validate_mqtt_probe_host("192.168.1.42").unwrap(),
            "192.168.1.42"
        );
        assert_eq!(validate_mqtt_probe_host("10.0.0.5").unwrap(), "10.0.0.5");
    }

    #[test]
    fn validate_mqtt_host_rejects_public_and_external_hosts() {
        assert!(validate_mqtt_probe_host("").is_err());
        assert!(validate_mqtt_probe_host("8.8.8.8").is_err());
        assert!(validate_mqtt_probe_host("broker.hivemq.com").is_err());
        assert!(validate_mqtt_probe_host("2001:4860:4860::8888").is_err());
    }

    #[test]
    fn build_mqtt_connect_packet_has_valid_header_and_length() {
        let packet = build_mqtt_connect_packet();
        assert_eq!(packet[0], 0x10); // CONNECT
        assert_eq!(packet[1] as usize, packet.len() - 2);
        assert_eq!(&packet[4..8], b"MQTT");
        assert_eq!(packet[8], 0x04); // MQTT 3.1.1
        assert_eq!(packet[9], 0x02); // Clean Session, no credentials
    }

    #[test]
    fn parse_mqtt_connack_handles_valid_and_invalid_frames() {
        assert_eq!(parse_mqtt_connack(&[0x20, 0x02, 0x00, 0x00]).unwrap(), 0x00);
        assert_eq!(parse_mqtt_connack(&[0x20, 0x02, 0x00, 0x05]).unwrap(), 0x05);
        assert!(parse_mqtt_connack(&[0x20, 0x02]).is_err());
        assert!(parse_mqtt_connack(&[0x30, 0x02, 0x00, 0x00]).is_err());
    }
}
