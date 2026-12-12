use super::{
    boot::{
        allow_remote_origin, free_port, next_port, session_url, spawn_child, wait_for_ready, Launch,
    },
    fatal,
    logs::append_log,
    State,
};
use crate::{secrets, settings};
use std::{
    sync::{
        atomic::{AtomicU16, Ordering},
        Arc,
    },
    thread,
    time::{Duration, Instant},
};
use tauri::{async_runtime::Receiver, AppHandle, Manager, Wry};
use tauri_plugin_shell::process::CommandEvent;

/// Stderr kept for one spawn, capped so a chatty server cannot grow it forever.
const STDERR_LIMIT: usize = 64 * 1024;

/// One automatic restart is allowed, and another only after this quiet window.
const RESTART_WINDOW: Duration = Duration::from_secs(30);
const RESTART_LIMIT: u32 = 1;

/// True when the supervisor may start the sidecar again.
/// `since_last` is the time since the previous restart.
fn restart_allowed(restarts: u32, since_last: Option<Duration>) -> bool {
    match since_last {
        None => true,
        Some(elapsed) => restarts < RESTART_LIMIT || elapsed >= RESTART_WINDOW,
    }
}

/// Collects every stderr chunk of one spawn so a marker split across writes is still found.
#[derive(Default)]
struct StderrBuffer {
    text: String,
}

impl StderrBuffer {
    fn push(&mut self, chunk: &[u8]) {
        if self.text.len() >= STDERR_LIMIT {
            return;
        }

        self.text.push_str(&String::from_utf8_lossy(chunk));
    }

    fn text(&self) -> &str {
        &self.text
    }

    fn addr_in_use(&self) -> bool {
        self.text.contains("EADDRINUSE")
    }
}

/// Keeps the sidecar alive with one restart, switching port on EADDRINUSE.
pub(crate) async fn supervise(
    app: AppHandle<Wry>,
    mut launch: Launch,
    mut receiver: Receiver<CommandEvent>,
    allowed_port: Arc<AtomicU16>,
) {
    let mut restarts = 0;
    let mut last_restart: Option<Instant> = None;
    loop {
        let mut stderr = StderrBuffer::default();
        let mut code = None;
        let mut stdout = Vec::new();

        while let Some(event) = receiver.recv().await {
            match event {
                CommandEvent::Stdout(bytes) => feed_stdout(&app, &mut stdout, &bytes),
                CommandEvent::Stderr(bytes) => {
                    stderr.push(&bytes);
                    append_log(&bytes);
                }
                CommandEvent::Error(error) => {
                    stderr.push(error.as_bytes());
                    append_log(format!("[unplatform-ai] sidecar error: {error}").as_bytes());
                }
                CommandEvent::Terminated(payload) => {
                    flush_stdout(&app, &mut stdout);
                    code = payload.code;
                    break;
                }
                _ => {}
            }
        }

        app.state::<State>().child.lock().unwrap().take();
        if shutting_down(&app) {
            return;
        }
        if code == Some(75) {
            let text = stderr.text().trim();
            let detail = if text.is_empty() {
                "The server lock is held by another instance."
            } else {
                text
            };
            fatal(&app, detail);
            return;
        }
        let since_last = last_restart.map(|at| at.elapsed());
        if !restart_allowed(restarts, since_last) {
            fatal(&app, "Server stopped. Check the log for details.");
            return;
        }
        if since_last.is_some_and(|elapsed| elapsed >= RESTART_WINDOW) {
            restarts = 0;
        }

        restarts += 1;
        last_restart = Some(Instant::now());
        let addr_in_use = stderr.addr_in_use();
        append_log(b"[unplatform-ai] server stopped, restarting");
        let _ = tauri::async_runtime::spawn_blocking(|| {
            thread::sleep(Duration::from_millis(500));
        })
        .await;
        if shutting_down(&app) {
            return;
        }

        if addr_in_use {
            let port = if restarts == 1 {
                next_port(launch.port)
            } else {
                free_port()
            };
            switch_port(&app, &mut launch, &allowed_port, port);
        }

        match spawn_child(&app, &launch) {
            Ok(next) => {
                receiver = next;
                let ready = tauri::async_runtime::spawn_blocking({
                    let allowed_port = allowed_port.clone();
                    let boot_nonce = launch.boot_nonce.clone();
                    move || wait_for_ready(allowed_port, &boot_nonce)
                })
                .await
                .unwrap_or(None);
                let Some(port) = ready else {
                    fatal(&app, "Server restarted but did not become ready.");
                    return;
                };
                allowed_port.store(port, Ordering::SeqCst);
                if port != launch.port {
                    switch_port(&app, &mut launch, &allowed_port, port);
                }
                if let Err(error) = allow_remote_origin(&app, port) {
                    fatal(&app, &error);
                    return;
                }
                if shutting_down(&app) {
                    return;
                }
                if let Some(window) = app.get_webview_window("main") {
                    if let Ok(url) = launch.session_url.parse() {
                        let _ = window.navigate(url);
                    }
                }
            }
            Err(error) => {
                fatal(&app, &error);
                return;
            }
        }
    }
}

/// Splits sidecar stdout on newlines, secrets lines never reach the log.
fn feed_stdout(app: &AppHandle<Wry>, buffer: &mut Vec<u8>, bytes: &[u8]) {
    buffer.extend_from_slice(bytes);
    while let Some(index) = buffer.iter().position(|byte| *byte == b'\n') {
        let line: Vec<u8> = buffer.drain(..=index).collect();
        emit_stdout_line(app, &line[..line.len() - 1]);
    }
}

fn flush_stdout(app: &AppHandle<Wry>, buffer: &mut Vec<u8>) {
    if buffer.is_empty() {
        return;
    }
    let line = std::mem::take(buffer);
    emit_stdout_line(app, &line);
}

fn emit_stdout_line(app: &AppHandle<Wry>, line: &[u8]) {
    let text = String::from_utf8_lossy(line);
    let text = text.trim_end_matches('\r');
    if let Some(payload) = text.strip_prefix(secrets::PREFIX) {
        handle_secret_line(app, payload);
        return;
    }
    if !line.is_empty() {
        append_log(line);
    }
}

fn handle_secret_line(app: &AppHandle<Wry>, payload: &str) {
    let spawn = app.state::<State>().spawn_count.load(Ordering::SeqCst);
    let request = match secrets::parse(payload) {
        Ok(request) => request,
        Err(_) => {
            append_log(b"[unplatform-ai] bad secrets request");
            if let Some(id) = secrets::request_id(payload) {
                secrets::send(app, &secrets::bad_request_line(id), spawn);
            }
            return;
        }
    };
    let app = app.clone();
    let _ = tauri::async_runtime::spawn_blocking(move || {
        let result = secrets::execute(&request);
        let status = if result.is_ok() { "ok" } else { "failed" };
        append_log(
            format!(
                "[unplatform-ai] secrets op {} {} {}",
                request.op, request.name, status
            )
            .as_bytes(),
        );
        secrets::send(&app, &secrets::reply_line(request.id, result), spawn);
    });
}

fn shutting_down(app: &AppHandle<Wry>) -> bool {
    app.state::<State>().shutting_down.load(Ordering::Relaxed)
}

/// Moves the launch, runtime state and persisted settings to a new port.
fn switch_port(app: &AppHandle<Wry>, launch: &mut Launch, allowed_port: &AtomicU16, port: u16) {
    launch.port = port;
    launch.session_url = session_url(port, &launch.token);
    allowed_port.store(port, Ordering::SeqCst);
    if let Some(runtime) = app.state::<State>().runtime.lock().unwrap().as_mut() {
        runtime.port = port;
    }
    if let Some(stored) = app.state::<State>().launch.lock().unwrap().as_mut() {
        *stored = launch.clone();
    }
    if let Err(error) = settings::update(|desktop| desktop.port = port) {
        append_log(format!("[unplatform-ai] could not save port {port}: {error}").as_bytes());
    }
    append_log(format!("[unplatform-ai] port {port} selected after EADDRINUSE").as_bytes());
}

#[cfg(test)]
mod tests {
    use super::{restart_allowed, StderrBuffer, RESTART_WINDOW, STDERR_LIMIT};
    use std::time::Duration;

    #[test]
    fn restarts_once_then_stops_inside_the_window() {
        assert!(restart_allowed(0, None));
        assert!(!restart_allowed(1, Some(Duration::from_secs(5))));
        assert!(!restart_allowed(1, Some(RESTART_WINDOW - Duration::from_millis(1))));
    }

    #[test]
    fn restarts_again_after_the_window() {
        assert!(restart_allowed(1, Some(RESTART_WINDOW)));
        assert!(restart_allowed(1, Some(RESTART_WINDOW + Duration::from_secs(10))));
    }

    #[test]
    fn finds_the_marker_split_across_three_chunks() {
        let mut stderr = StderrBuffer::default();
        stderr.push(b"listen failed: EADD");
        stderr.push(b"RIN");
        stderr.push(b"USE 127.0.0.1");

        assert!(stderr.addr_in_use());
    }

    #[test]
    fn ignores_a_restart_message_without_the_marker() {
        let mut stderr = StderrBuffer::default();
        stderr.push(b"server stopped, restarting");

        assert!(!stderr.addr_in_use());
    }

    #[test]
    fn stops_collecting_once_the_limit_is_reached() {
        let mut stderr = StderrBuffer::default();
        stderr.push(&vec![b'a'; STDERR_LIMIT]);
        stderr.push(b"ignored");

        assert_eq!(stderr.text().len(), STDERR_LIMIT);
        assert!(!stderr.text().contains("ignored"));
    }
}
