use super::LOG_LIMIT;
use crate::settings;
use std::{
    fs::{self, OpenOptions},
    io::Write,
    path::Path,
};
use time::{format_description::well_known::Rfc3339, OffsetDateTime};

/// True when the line already starts with an ISO timestamp from the sidecar.
fn has_timestamp(line: &[u8]) -> bool {
    line.len() >= 20
        && line[0] == b'['
        && line[1..5].iter().all(u8::is_ascii_digit)
        && line[5] == b'-'
        && line[6..8].iter().all(u8::is_ascii_digit)
        && line[8] == b'-'
        && line[9..11].iter().all(u8::is_ascii_digit)
        && line[11] == b'T'
        && line[12..14].iter().all(u8::is_ascii_digit)
        && line[14] == b':'
        && line[15..17].iter().all(u8::is_ascii_digit)
        && line[17] == b':'
        && line[18..20].iter().all(u8::is_ascii_digit)
}

fn now_prefix() -> String {
    let stamp = OffsetDateTime::now_utc()
        .format(&Rfc3339)
        .unwrap_or_else(|_| String::from("1970-01-01T00:00:00Z"));

    format!("[{stamp}] ")
}

/// Adds one timestamp prefix unless the line already carries one.
fn timestamped(line: &[u8]) -> Vec<u8> {
    if has_timestamp(line) {
        return line.to_vec();
    }

    let mut output = now_prefix().into_bytes();
    output.extend_from_slice(line);
    output
}

/// Appends a sidecar log line, rotating the file once it reaches the limit.
pub(crate) fn append_log(line: &[u8]) {
    append_to("server.log", line);
}

/// Appends a shell log line, using the same rotation as the sidecar log.
pub(crate) fn append_desktop_log(line: &[u8]) {
    append_to("desktop.log", line);
}

fn append_to(name: &str, line: &[u8]) {
    let Ok(logs) = settings::logs_dir() else {
        return;
    };
    if fs::create_dir_all(&logs).is_err() {
        return;
    }
    let log = logs.join(name);
    if fs::metadata(&log).is_ok_and(|metadata| metadata.len() >= LOG_LIMIT) {
        rotate_logs(&log);
    }
    let Ok(mut file) = OpenOptions::new().create(true).append(true).open(&log) else {
        return;
    };
    let _ = file.write_all(&timestamped(line));
    if !line.ends_with(b"\n") {
        let _ = file.write_all(b"\n");
    }
}

fn rotate_logs(log: &Path) {
    let third = log.with_extension("log.3");
    let second = log.with_extension("log.2");
    let first = log.with_extension("log.1");
    let _ = fs::remove_file(&third);
    let _ = fs::rename(&second, &third);
    let _ = fs::rename(&first, &second);
    let _ = fs::rename(log, &first);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_a_sidecar_timestamp() {
        assert!(has_timestamp(b"[2026-11-26T20:00:00.000Z] hello\n"));
        assert!(!has_timestamp(b"[unplatform-ai] hello\n"));
        assert!(!has_timestamp(b"short"));
    }

    #[test]
    fn keeps_an_existing_timestamp() {
        let line = b"[2026-11-26T20:00:00.000Z] hello\n";

        assert_eq!(timestamped(line), line.to_vec());
    }

    #[test]
    fn prefixes_a_line_without_one() {
        let line = timestamped(b"[unplatform-ai] hello\n");

        assert!(has_timestamp(&line));
        assert!(line.ends_with(b"[unplatform-ai] hello\n"));
    }
}
