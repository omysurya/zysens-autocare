/// Parse one ELM327 response line into bytes. Lines carrying an ISO-TP frame
/// index such as `0: 49 02 01 ...` are accepted. Anything that is not pure hex
/// (for example `SEARCHING...`) is rejected.
pub fn parse_hex_line(line: &str) -> Option<Vec<u8>> {
    let line = line.trim();
    if line.is_empty() {
        return None;
    }
    let payload = line.rsplit_once(':').map_or(line, |(_, tail)| tail);
    let mut cleaned = String::new();
    for ch in payload.chars() {
        if ch.is_whitespace() {
            continue;
        }
        if ch.is_ascii_hexdigit() {
            cleaned.push(ch.to_ascii_uppercase());
        } else {
            return None;
        }
    }
    if cleaned.is_empty() {
        return None;
    }
    // A 3-nibble 11-bit CAN header (`7E8 41 0C ...`) leaves an odd number of
    // hex digits. Drop its first nibble so the payload stays byte aligned;
    // callers look for the response mode, not for a fixed offset.
    if cleaned.len() % 2 != 0 {
        cleaned.remove(0);
    }
    if cleaned.is_empty() {
        return None;
    }
    (0..cleaned.len())
        .step_by(2)
        .map(|i| u8::from_str_radix(&cleaned[i..i + 2], 16).ok())
        .collect()
}

/// Split an ELM327 response on `\r` and `\n` (the adapter uses `\r` only).
pub fn response_lines(text: &str) -> impl Iterator<Item = &str> {
    text.split(['\r', '\n'])
        .map(str::trim)
        .filter(|line| !line.is_empty())
}

pub fn to_hex(bytes: &[u8]) -> String {
    bytes
        .iter()
        .map(|b| format!("{b:02X}"))
        .collect::<Vec<_>>()
        .join(" ")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_spaced_line() {
        assert_eq!(
            parse_hex_line("41 0C 1A F8"),
            Some(vec![0x41, 0x0C, 0x1A, 0xF8])
        );
    }

    #[test]
    fn parses_frame_prefixed_line() {
        assert_eq!(
            parse_hex_line("0: 49 02 01 4D"),
            Some(vec![0x49, 0x02, 0x01, 0x4D])
        );
    }

    #[test]
    fn rejects_noise() {
        assert_eq!(parse_hex_line("SEARCHING..."), None);
        assert_eq!(parse_hex_line("BUS INIT: OK"), None);
        assert_eq!(parse_hex_line("410C1AG"), None);
    }

    #[test]
    fn realigns_three_nibble_can_header() {
        assert_eq!(
            parse_hex_line("7E8 41 0C 1A F8"),
            Some(vec![0xE8, 0x41, 0x0C, 0x1A, 0xF8])
        );
    }
}
