/// Decode the data bytes of a Mode 01 response into a single number.
/// PIDs whose payload is a status bitmap return `None`.
pub fn decode(pid: u8, data: &[u8]) -> Option<f64> {
    let a = *data.first()? as f64;
    let b = data.get(1).map(|value| *value as f64);
    let word = || b.map(|b| a * 256.0 + b);
    let value = match pid {
        0x04 => a * 100.0 / 255.0,
        0x05 => a - 40.0,
        0x06 | 0x07 | 0x08 | 0x09 => (a - 128.0) * 100.0 / 128.0,
        0x0A => a * 3.0,
        0x0B => a,
        0x0C => word()? / 4.0,
        0x0D => a,
        0x0E => a / 2.0 - 64.0,
        0x0F => a - 40.0,
        0x10 => word()? / 100.0,
        0x11 => a * 100.0 / 255.0,
        0x14..=0x1B => a / 200.0,
        0x1F => word()?,
        0x21 => word()?,
        0x22 => word()? * 0.079,
        0x23 => word()? * 10.0,
        // Wide-band O2 sensors: equivalence ratio (lambda) in the first word.
        0x24..=0x2B | 0x34..=0x3B => word()? * 2.0 / 65535.0,
        0x2C | 0x2E => a * 100.0 / 255.0,
        0x2F => a * 100.0 / 255.0,
        0x30 => a,
        0x31 => word()?,
        0x32 => word()? / 4.0 - 8192.0,
        0x33 => a,
        0x3C..=0x3F => word()? / 10.0 - 40.0,
        0x42 => word()? / 1000.0,
        0x43 => word()? * 100.0 / 255.0,
        0x44 => word()? / 32768.0,
        0x45 => a * 100.0 / 255.0,
        0x46 => a - 40.0,
        0x47 | 0x48 | 0x49 | 0x4A | 0x4B | 0x4C => a * 100.0 / 255.0,
        0x4D | 0x4E => word()?,
        // PID 51 is the fuel type enum (see `elm::fuel_type_label`), not a number.
        0x52 => a * 100.0 / 255.0,
        0x53 => word()? / 200.0,
        0x59 => word()? * 10.0,
        0x5A | 0x5B => a * 100.0 / 255.0,
        0x5C => a - 40.0,
        0x5D => word()? / 128.0 - 210.0,
        0x5E => word()? / 20.0,
        0x61 | 0x62 | 0x64 => a - 125.0,
        0x63 => word()?,
        0x65 => a * 100.0 / 255.0,
        0xA6 => {
            let c = *data.get(2)? as f64;
            let d = *data.get(3)? as f64;
            (a * 16_777_216.0 + b? * 65_536.0 + c * 256.0 + d) / 10.0
        }
        _ => return None,
    };
    Some(value)
}

/// Expand a 4-byte "supported PIDs" bitmap into PID numbers.
/// `base` is the PID of the request (0x00, 0x20, 0x40, ...).
pub fn supported_from_bitmap(data: &[u8], base: u8) -> Vec<u8> {
    let mut out = Vec::new();
    for index in 0..32usize {
        let set = data
            .get(index / 8)
            .is_some_and(|byte| byte & (0x80 >> (index % 8)) != 0);
        if set {
            out.push(base.wrapping_add(index as u8 + 1));
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn close(actual: Option<f64>, expected: f64) {
        let actual = actual.expect("value");
        assert!((actual - expected).abs() < 0.001, "{actual} != {expected}");
    }

    #[test]
    fn decodes_rpm() {
        close(decode(0x0C, &[0x1A, 0xF8]), 1726.0);
    }

    #[test]
    fn decodes_temperature_and_voltage() {
        close(decode(0x05, &[0x50]), 40.0);
        close(decode(0x42, &[0x36, 0x0E]), 13.838);
    }

    #[test]
    fn decodes_fuel_trim() {
        close(decode(0x06, &[0x80]), 0.0);
        close(decode(0x06, &[0x90]), 12.5);
    }

    #[test]
    fn decodes_odometer() {
        close(decode(0xA6, &[0x00, 0x12, 0xD6, 0x80]), 123_456.0);
    }

    #[test]
    fn decodes_fuel_rail_and_lambda() {
        close(decode(0x23, &[0x0B, 0xB8]), 30_000.0);
        close(decode(0x24, &[0x80, 0x00, 0x00, 0x00]), 1.00002);
        close(decode(0x59, &[0x03, 0xE8]), 10_000.0);
        assert_eq!(decode(0x24, &[0x80]), None);
    }

    #[test]
    fn decodes_ethanol_and_evap() {
        close(decode(0x52, &[0xFF]), 100.0);
        close(decode(0x53, &[0x03, 0xE8]), 5.0);
        assert_eq!(decode(0x51, &[0x08]), None);
    }

    #[test]
    fn expands_bitmap() {
        let pids = supported_from_bitmap(&[0xBE, 0x3F, 0xA8, 0x13], 0x00);
        assert!(pids.contains(&0x01));
        assert!(pids.contains(&0x0C));
        assert!(pids.contains(&0x20));
        assert!(!pids.contains(&0x02));
    }
}
