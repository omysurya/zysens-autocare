use crate::hex::{parse_hex_line, response_lines};

/// Convert a two-byte DTC pair into the usual `P0133` form.
pub fn format_dtc(first: u8, second: u8) -> String {
    let letter = match first >> 6 {
        0 => 'P',
        1 => 'C',
        2 => 'B',
        _ => 'U',
    };
    let digit = (first >> 4) & 0x03;
    let rest = ((first as u16 & 0x0F) << 8) | second as u16;
    format!("{letter}{digit}{rest:03X}")
}

/// Parse a Mode 03 / 07 / 0A response. `response_mode` is 0x43, 0x47 or 0x4A.
/// Handles K-line / J1850 (code pairs only) and CAN (a count byte first, and
/// multi-frame answers split over `0:` / `1:` lines).
pub fn parse(text: &str, response_mode: u8) -> Vec<String> {
    let mut messages: Vec<Vec<u8>> = Vec::new();
    let mut frames: Vec<u8> = Vec::new();
    for line in response_lines(text) {
        let Some(bytes) = parse_hex_line(line) else {
            continue;
        };
        if line.contains(':') {
            frames.extend(bytes);
        } else {
            messages.push(bytes);
        }
    }
    if !frames.is_empty() {
        messages.push(frames);
    }

    let mut codes = Vec::new();
    for bytes in messages {
        let Some(start) = bytes.iter().take(5).position(|byte| *byte == response_mode) else {
            continue;
        };
        let mut body = &bytes[start + 1..];
        // CAN: odd length means a leading DTC count, as long as only padding
        // follows the counted codes. Otherwise it is plain code pairs.
        if body.len() % 2 == 1 {
            let counted = 1 + 2 * body[0] as usize;
            if counted <= body.len() && body[counted..].iter().all(|byte| *byte == 0) {
                body = &body[1..counted];
            }
        }
        for pair in body.chunks_exact(2) {
            if pair == [0, 0] {
                continue;
            }
            let code = format_dtc(pair[0], pair[1]);
            if !codes.contains(&code) {
                codes.push(code);
            }
        }
    }
    codes
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn formats_codes() {
        assert_eq!(format_dtc(0x01, 0x33), "P0133");
        assert_eq!(format_dtc(0x03, 0x00), "P0300");
        assert_eq!(format_dtc(0xC1, 0x23), "U0123");
    }

    #[test]
    fn parses_response() {
        let codes = parse("43 01 33 01 71 00 00 00\r", 0x43);
        assert_eq!(codes, vec!["P0133", "P0171"]);
    }

    #[test]
    fn empty_response_is_empty() {
        assert!(parse("43 00 00 00 00 00 00\r", 0x43).is_empty());
        assert!(parse("NO DATA\r", 0x43).is_empty());
    }

    #[test]
    fn parses_with_can_header() {
        assert_eq!(parse("7E8 43 01 33 01 71", 0x43), vec!["P0133", "P0171"]);
    }

    #[test]
    fn can_count_byte_is_skipped() {
        assert_eq!(parse("43 02 01 33 01 71", 0x43), vec!["P0133", "P0171"]);
        assert_eq!(parse("43 02 01 33 01 71 00 00", 0x43), vec!["P0133", "P0171"]);
        assert!(parse("43 00", 0x43).is_empty());
    }

    #[test]
    fn can_multi_frame_is_joined() {
        let text = "00A\r0: 43 03 01 33 01\r1: 71 03 00\r";
        assert_eq!(parse(text, 0x43), vec!["P0133", "P0171", "P0300"]);
    }

    #[test]
    fn kline_single_code_is_not_a_count() {
        assert_eq!(parse("43 01 33 00 00 00 00", 0x43), vec!["P0133"]);
    }
}
