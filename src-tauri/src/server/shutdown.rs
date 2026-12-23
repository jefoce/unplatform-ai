#[cfg(test)]
use super::shutdown_waits::{DOWNLOAD_WAIT_MS, IMAGE_WAIT_MS};
use super::{
    boot::{self, Health},
    logs::append_log,
    shutdown_waits::WORK_WAIT_MS,
    supervisor::supervise,
    RuntimeInfo, State, SHUTDOWN_TIMEOUT,
};
use crate::settings;
use std::{
    sync::atomic::Ordering,
    thread,
    time::{Duration, Instant},
};
use tauri::{AppHandle, Manager, Wry};
use tauri_plugin_dialog::{
    DialogExt, MessageDialogButtons, MessageDialogKind, MessageDialogResult,
};

// Generated from src/core/constants.ts by scripts/shutdown-waits.mjs.
#[cfg(test)]
const IMAGE_WORK_WAIT: Duration = Duration::from_millis(IMAGE_WAIT_MS);
#[cfg(test)]
const DOWNLOAD_WORK_WAIT: Duration = Duration::from_millis(DOWNLOAD_WAIT_MS);
// Quitting waits for the slowest case, never less than the image waves.
const WORK_WAIT: Duration = Duration::from_millis(WORK_WAIT_MS);
const WORK_POLL: Duration = Duration::from_millis(250);
// A skipped ExitRequested must not stall the quit. Only the consented quit keeps the work wait.
const EXIT_WAIT: Duration = Duration::from_secs(5);

#[derive(Default)]
pub(crate) struct Pending {
    generating: u32,
    custom_video: u32,
    downloading: u32,
    sending: u32,
    image_sending: u32,
    uploading: u32,
    grace: u32,
    tools: u32,
}

impl Pending {
    fn from_health(health: Option<Health>) -> Self {
        let Some(health) = health else {
            return Self::default();
        };
        Self {
            generating: health.generating,
            custom_video: health.custom_video,
            downloading: health.downloading,
            sending: health.sending,
            image_sending: health.image_sending,
            uploading: health.uploading,
            grace: health.grace,
            tools: health.tools,
        }
    }

    pub(crate) fn busy(&self) -> bool {
        self.generating
            + self.custom_video
            + self.downloading
            + self.sending
            + self.image_sending
            + self.uploading
            + self.grace
            + self.tools
            > 0
    }

    pub(crate) fn needs_wait(&self) -> bool {
        self.sending + self.image_sending + self.downloading + self.tools > 0
    }

    /// A confirmed quit waits only for sends. Downloads resume next launch.
    pub(crate) fn needs_send_wait(&self) -> bool {
        self.sending + self.image_sending > 0
    }

    fn has_videos(&self) -> bool {
        self.generating
            + self.custom_video
            + self.downloading
            + self.sending
            + self.uploading
            + self.grace
            > 0
    }
}

/// Dialog title that names the kinds still running.
fn quit_title(pending: &Pending) -> &'static str {
    match (
        pending.has_videos(),
        pending.image_sending > 0,
        pending.tools > 0,
    ) {
        (true, true, true) => "Videos, images and tools still in progress",
        (true, true, false) => "Videos and images still in progress",
        (true, false, true) => "Videos and tools still in progress",
        (true, false, false) => "Videos still in progress",
        (false, true, true) => "Images and tools still in progress",
        (false, true, false) => "Images still in progress",
        (false, false, true) => "Tools still in progress",
        (false, false, false) => "Videos still in progress",
    }
}

/// Posts to the sidecar shutdown route with its session cookie.
fn request_shutdown(runtime: &RuntimeInfo, timeout: Duration) {
    let origin = format!("http://127.0.0.1:{}", runtime.port);
    let cookie = format!("upai_session={}", runtime.token);
    let _ = ureq::post(&format!("{origin}/api/system/shutdown"))
        .timeout(timeout)
        .set("Cookie", &cookie)
        .set("Origin", &origin)
        .call();
}

/// Prevents the default exit, then hands off to the shared quit guard.
pub fn shutdown_then_exit(app: &AppHandle<Wry>, api: tauri::ExitRequestApi) {
    let state = app.state::<State>();
    if state.exiting.load(Ordering::Relaxed) {
        return;
    }
    api.prevent_exit();
    start_guarded_quit(app);
}

/// One guard for every quit path so pending work is confirmed before the sidecar stops.
pub(crate) fn start_guarded_quit(app: &AppHandle<Wry>) {
    let state = app.state::<State>();
    if state.exiting.load(Ordering::Relaxed) {
        return;
    }
    if state.shutting_down.swap(true, Ordering::SeqCst) {
        return;
    }
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let pending = pending_work(&app).await;
        if !confirm_quit(&app, &pending, quit_title(&pending)).await {
            app.state::<State>()
                .shutting_down
                .store(false, Ordering::SeqCst);
            return;
        }
        shutdown(&app, pending.needs_send_wait()).await;
    });
}

/// Last resort for abnormal process teardown that skips ExitRequested.
pub fn emergency_cleanup(app: &AppHandle<Wry>) {
    let state = app.state::<State>();
    if state.exiting.load(Ordering::Relaxed) {
        return;
    }
    state.shutting_down.store(true, Ordering::SeqCst);

    let runtime = state.runtime.lock().unwrap().clone();
    let health = runtime
        .as_ref()
        .and_then(|runtime| boot::health(runtime.port));

    if let Some(runtime) = runtime {
        request_shutdown(&runtime, Duration::from_secs(2));
    }

    let deadline = Instant::now() + EXIT_WAIT;
    while state.child.lock().unwrap().is_some() && Instant::now() < deadline {
        thread::sleep(Duration::from_millis(50));
    }

    if let Some(child) = state.child.lock().unwrap().take() {
        let _ = child.kill();
        if let Some(line) = still_running_line(health.as_ref()) {
            append_log(line.as_bytes());
        }
    };
}

/// Names the work a capped exit interrupted. None when nothing was left running.
fn still_running_line(health: Option<&Health>) -> Option<String> {
    let Some(health) = health else {
        return Some("[unplatform-ai] exit wait ended with no health reply".to_string());
    };
    let groups = [
        ("generating", health.generating),
        ("custom video", health.custom_video),
        ("downloading", health.downloading),
        ("sending", health.sending),
        ("image sending", health.image_sending),
        ("uploading", health.uploading),
        ("grace", health.grace),
        ("tools", health.tools),
    ];
    let parts: Vec<String> = groups
        .into_iter()
        .filter(|(_, count)| *count > 0)
        .map(|(name, count)| format!("{name} {count}"))
        .collect();

    if parts.is_empty() {
        return None;
    }

    Some(format!(
        "[unplatform-ai] exit wait ended, still running: {}",
        parts.join(", ")
    ))
}

pub(crate) async fn pending_work(app: &AppHandle<Wry>) -> Pending {
    let runtime = app.state::<State>().runtime.lock().unwrap().clone();
    let Some(runtime) = runtime else {
        return Pending::default();
    };
    let health = tauri::async_runtime::spawn_blocking(move || boot::health(runtime.port))
        .await
        .ok()
        .flatten();
    Pending::from_health(health)
}

/// True only for the Quit anyway answer. Keep running, Cancel and other answers keep the app open.
fn quit_confirmed(choice: &MessageDialogResult) -> bool {
    matches!(choice, MessageDialogResult::Custom(label) if label == "Quit anyway")
}

/// True when the quit may proceed: nothing is pending, or the user confirmed Quit anyway.
fn quit_allowed(pending: &Pending, choice: Option<&MessageDialogResult>) -> bool {
    if !pending.busy() {
        return true;
    }
    choice.is_some_and(quit_confirmed)
}

/// True when the quit may proceed. Asks only for pending work. Runs off the main thread because the dialog blocks.
pub(crate) async fn confirm_quit(app: &AppHandle<Wry>, pending: &Pending, title: &str) -> bool {
    let choice = if pending.busy() {
        Some(show_quit_dialog(app, pending, title).await)
    } else {
        None
    };

    quit_allowed(pending, choice.as_ref())
}

async fn show_quit_dialog(
    app: &AppHandle<Wry>,
    pending: &Pending,
    title: &str,
) -> MessageDialogResult {
    let app = app.clone();
    let message = guard_text(pending);
    let title = title.to_string();

    tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .message(message)
            .title(title)
            .kind(MessageDialogKind::Warning)
            .buttons(MessageDialogButtons::OkCancelCustom(
                "Keep running".to_string(),
                "Quit anyway".to_string(),
            ))
            .blocking_show_with_result()
    })
    .await
    .unwrap_or(MessageDialogResult::Cancel)
}

fn guard_text(pending: &Pending) -> String {
    let lines: Vec<String> = [
        group(
            pending.generating,
            "1 video keeps generating on OpenRouter, and the app downloads it when you open it again. Finished videos are kept only for a limited time, so open the app again within a few hours.",
            "{} videos keep generating on OpenRouter, and the app downloads them when you open it again. Finished videos are kept only for a limited time, so open the app again within a few hours.",
        ),
        group(
            pending.custom_video,
            "1 ComfyUI video keeps running in ComfyUI. The app picks it up on the next start.",
            "{} ComfyUI videos keep running in ComfyUI. The app picks them up on the next start.",
        ),
        group(
            pending.downloading,
            "1 video is being saved right now. Its download restarts the next time you open the app.",
            "{} videos are being saved right now. Their downloads restart the next time you open the app.",
        ),
        group(
            pending.sending,
            "1 video is being sent right now. The app finishes sending before it quits (up to five minutes).",
            "{} videos are being sent right now. The app finishes sending before it quits (up to five minutes).",
        ),
        group(
            pending.image_sending,
            "1 image request is still generating. If you quit now, it may be charged and lost.",
            "{} image requests are still generating. If you quit now, they may be charged and lost.",
        ),
        group(
            pending.tools,
            "1 tool is still running. Quitting cancels it before the app exits.",
            "{} tools are still running. Quitting cancels them before the app exits.",
        ),
        group(
            pending.uploading,
            "1 video is uploading right now. Quitting stops the upload and you can run it again, nothing was charged.",
            "{} videos are uploading right now. Quitting stops the uploads and you can run them again, nothing was charged.",
        ),
        group(
            pending.grace,
            "1 video has not been sent yet. If the app stays closed for more than a minute, it will not be sent.",
            "{} videos have not been sent yet. If the app stays closed for more than a minute, they will not be sent.",
        ),
    ]
    .into_iter()
    .flatten()
    .collect();

    lines.join("\n\n")
}

fn group(count: u32, one: &str, many: &str) -> Option<String> {
    if count == 0 {
        return None;
    }
    Some(if count == 1 {
        one.to_string()
    } else {
        many.replace("{}", &count.to_string())
    })
}

/// Stops the sidecar and marks the app as exiting, without exiting the process.
pub(crate) async fn stop_server(app: &AppHandle<Wry>, wait_work: bool) {
    app.state::<State>()
        .shutting_down
        .store(true, Ordering::SeqCst);
    let state = app.state::<State>();
    let runtime = state.runtime.lock().unwrap().clone();

    if wait_work {
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.set_title("Unplatform AI (finishing work...)");
        }
    }

    if let Some(runtime) = runtime.clone() {
        let _ = tauri::async_runtime::spawn_blocking(move || {
            request_shutdown(&runtime, Duration::from_secs(2));
        })
        .await;
    }

    let mut deadline = Instant::now()
        + if wait_work {
            WORK_WAIT
        } else {
            SHUTDOWN_TIMEOUT
        };
    let mut watching_work = wait_work;
    loop {
        if state.child.lock().unwrap().is_none() || Instant::now() >= deadline {
            break;
        }
        if watching_work {
            let port = runtime.as_ref().map(|runtime| runtime.port);
            let still_working = match port {
                Some(port) => tauri::async_runtime::spawn_blocking(move || boot::health(port))
                    .await
                    .ok()
                    .flatten()
                    .is_some_and(|health| {
                        health.sending + health.image_sending + health.downloading > 0
                    }),
                None => false,
            };
            if !still_working {
                watching_work = false;
                deadline = deadline.min(Instant::now() + SHUTDOWN_TIMEOUT);
            }
        }
        let pause = if wait_work {
            WORK_POLL
        } else {
            Duration::from_millis(100)
        };
        let _ = tauri::async_runtime::spawn_blocking(move || thread::sleep(pause)).await;
    }

    if let Some(window) = app.get_webview_window("main") {
        settings::save_window_bounds(&window);
    }
    if let Some(child) = state.child.lock().unwrap().take() {
        let _ = child.kill();
    }
    state.exiting.store(true, Ordering::SeqCst);
}

/// Clears the flags the update stop set, so a restarted sidecar may run and respawn.
pub(crate) fn clear_stop_flags(app: &AppHandle<Wry>) {
    let state = app.state::<State>();
    state.shutting_down.store(false, Ordering::SeqCst);
    state.exiting.store(false, Ordering::SeqCst);
}

/// Starts the sidecar again after the stop that precedes an update install.
pub(crate) fn restart_sidecar(app: &AppHandle<Wry>) -> Result<(), String> {
    let launch = app.state::<State>().launch.lock().unwrap().clone();
    let Some(launch) = launch else {
        return Err("The server launch values are missing.".to_string());
    };
    let receiver = boot::spawn_child(app, &launch)?;
    let allowed_port = app.state::<State>().allowed_port.clone();
    tauri::async_runtime::spawn(supervise(app.clone(), launch, receiver, allowed_port));
    Ok(())
}

/// Blocks until the restarted sidecar reports ready for this launch.
pub(crate) fn wait_sidecar_ready(app: &AppHandle<Wry>) -> Result<(), String> {
    let state = app.state::<State>();
    let boot_nonce = state
        .launch
        .lock()
        .unwrap()
        .as_ref()
        .map(|launch| launch.boot_nonce.clone());
    let Some(boot_nonce) = boot_nonce else {
        return Err("The server launch values are missing.".to_string());
    };
    boot::wait_for_ready(state.allowed_port.clone(), &boot_nonce)
        .map(|_port| ())
        .ok_or_else(|| "The server did not become ready.".to_string())
}

/// Stops the sidecar, then exits. The quit path keeps its work wait.
async fn shutdown(app: &AppHandle<Wry>, wait_work: bool) {
    stop_server(app, wait_work).await;
    app.exit(0);
}

#[cfg(test)]
mod tests {
    use super::{
        guard_text, quit_allowed, quit_confirmed, still_running_line, Pending, DOWNLOAD_WORK_WAIT,
        EXIT_WAIT, IMAGE_WORK_WAIT, WORK_WAIT,
    };
    use crate::server::boot::Health;
    use serde_json::json;
    use tauri_plugin_dialog::MessageDialogResult;

    fn health_with_image_sending() -> Health {
        let fixture = json!({
            "app": "unplatform-ai",
            "pid": 4242,
            "version": "0.4.0",
            "desktop": true,
            "ready": true,
            "generating": 0,
            "customVideo": 0,
            "downloading": 0,
            "sending": 0,
            "imageSending": 1,
            "uploading": 0,
            "grace": 0,
            "tools": 0,
            "rssMb": 120
        });
        serde_json::from_value(fixture).expect("parse health")
    }

    fn health_with_tool() -> Health {
        let fixture = json!({
            "app": "unplatform-ai",
            "pid": 4242,
            "version": "0.4.0",
            "desktop": true,
            "ready": true,
            "generating": 0,
            "customVideo": 0,
            "downloading": 0,
            "sending": 0,
            "imageSending": 0,
            "uploading": 0,
            "grace": 0,
            "tools": 1,
            "rssMb": 120
        });
        serde_json::from_value(fixture).expect("parse health")
    }

    fn health_with_download() -> Health {
        let mut health = health_with_image_sending();
        health.image_sending = 0;
        health.downloading = 1;
        health
    }

    fn health_with_custom_video() -> Health {
        let mut health = health_with_download();
        health.downloading = 0;
        health.custom_video = 1;
        health
    }

    #[test]
    fn work_wait_covers_image_and_download_waits() {
        assert!(WORK_WAIT >= IMAGE_WORK_WAIT);
        assert!(WORK_WAIT >= DOWNLOAD_WORK_WAIT);
    }

    #[test]
    fn parses_image_sending_from_camel_case() {
        assert_eq!(health_with_image_sending().image_sending, 1);
    }

    #[test]
    fn image_sending_keeps_the_quit_guard_waiting() {
        let pending = Pending::from_health(Some(health_with_image_sending()));
        assert!(pending.busy());
        assert!(pending.needs_wait());
    }

    #[test]
    fn downloading_keeps_the_quit_guard_waiting() {
        let pending = Pending::from_health(Some(health_with_download()));
        assert!(pending.busy());
        assert!(pending.needs_wait());
    }

    #[test]
    fn download_only_does_not_need_a_send_wait() {
        let pending = Pending::from_health(Some(health_with_download()));
        assert!(!pending.needs_send_wait());
    }

    #[test]
    fn old_health_without_tools_defaults_to_zero() {
        let fixture = json!({
            "app": "unplatform-ai",
            "ready": true
        });
        let health: Health = serde_json::from_value(fixture).expect("parse old health");
        assert_eq!(health.tools, 0);
    }

    #[test]
    fn tools_keep_the_quit_guard_and_name_tools() {
        let pending = Pending::from_health(Some(health_with_tool()));

        assert!(pending.busy());
        assert!(pending.needs_wait());
        assert!(!pending.needs_send_wait());

        let one = guard_text(&Pending {
            tools: 1,
            ..Pending::default()
        });
        assert!(one.contains("1 tool is still running"));

        let many = guard_text(&Pending {
            tools: 2,
            ..Pending::default()
        });
        assert!(many.contains("2 tools are still running"));

        assert_eq!(
            super::quit_title(&Pending {
                tools: 1,
                ..Pending::default()
            }),
            "Tools still in progress"
        );
        assert_eq!(
            super::quit_title(&Pending {
                generating: 1,
                tools: 1,
                ..Pending::default()
            }),
            "Videos and tools still in progress"
        );

        let mut health = health_with_download();
        health.downloading = 0;
        health.tools = 1;
        let line = still_running_line(Some(&health)).expect("line");
        assert!(line.contains("tools 1"));
    }

    #[test]
    fn custom_video_keeps_the_guard_but_not_the_wait() {
        let pending = Pending::from_health(Some(health_with_custom_video()));

        assert!(pending.busy());
        assert!(!pending.needs_wait());

        let one = guard_text(&Pending {
            custom_video: 1,
            ..Pending::default()
        });
        assert!(one.contains("1 ComfyUI video keeps running in ComfyUI"));

        let many = guard_text(&Pending {
            custom_video: 2,
            ..Pending::default()
        });
        assert!(many.contains("2 ComfyUI videos keep running in ComfyUI"));
    }

    #[test]
    fn video_sending_keeps_the_quit_path_waiting() {
        let mut health = health_with_download();
        health.sending = 1;

        let pending = Pending::from_health(Some(health));
        assert!(pending.needs_send_wait());
    }

    #[test]
    fn counts_each_group_once() {
        let text = guard_text(&Pending {
            downloading: 1,
            ..Pending::default()
        });
        assert!(text.contains("being saved right now"));
        assert!(!text.contains("keeps generating"));
    }

    #[test]
    fn grace_only_says_not_sent() {
        let text = guard_text(&Pending {
            grace: 1,
            ..Pending::default()
        });
        assert!(text.contains("has not been sent yet"));
        assert!(!text.contains("keeps generating"));
    }

    #[test]
    fn image_sending_warns_about_the_charge() {
        let text = guard_text(&Pending {
            image_sending: 1,
            ..Pending::default()
        });
        assert!(text.contains("1 image request is still generating"));
        assert!(!text.contains("video"));
    }

    #[test]
    fn uploading_says_nothing_was_charged() {
        let text = guard_text(&Pending {
            uploading: 1,
            ..Pending::default()
        });
        assert!(text.contains("nothing was charged"));
    }

    #[test]
    fn quit_title_names_the_pending_kinds() {
        assert_eq!(
            super::quit_title(&Pending {
                generating: 1,
                ..Pending::default()
            }),
            "Videos still in progress"
        );
        assert_eq!(
            super::quit_title(&Pending {
                image_sending: 1,
                ..Pending::default()
            }),
            "Images still in progress"
        );
        assert_eq!(
            super::quit_title(&Pending {
                generating: 1,
                image_sending: 1,
                ..Pending::default()
            }),
            "Videos and images still in progress"
        );
    }

    #[test]
    fn the_exit_wait_stays_below_the_consented_work_wait() {
        assert_eq!(EXIT_WAIT.as_secs(), 5);
        assert!(EXIT_WAIT < WORK_WAIT);
    }

    #[test]
    fn names_the_work_a_capped_exit_left_running() {
        let mut health = health_with_download();
        health.sending = 2;

        let line = still_running_line(Some(&health)).expect("line");

        assert!(line.contains("sending 2"));
        assert!(line.contains("downloading 1"));
        assert!(!line.contains("generating"));
    }

    #[test]
    fn says_nothing_when_the_exit_left_no_work() {
        let mut health = health_with_download();
        health.downloading = 0;

        assert!(still_running_line(Some(&health)).is_none());
    }

    #[test]
    fn falls_back_to_a_reply_line_without_health() {
        let line = still_running_line(None).expect("line");

        assert!(line.contains("no health reply"));
    }

    fn custom(label: &str) -> MessageDialogResult {
        MessageDialogResult::Custom(label.to_string())
    }

    #[test]
    fn only_quit_anyway_confirms_quitting() {
        assert!(quit_confirmed(&custom("Quit anyway")));
        assert!(!quit_confirmed(&custom("Keep running")));
        assert!(!quit_confirmed(&custom("Later")));
        assert!(!quit_confirmed(&MessageDialogResult::Cancel));
        assert!(!quit_confirmed(&MessageDialogResult::Ok));
        assert!(!quit_confirmed(&MessageDialogResult::Yes));
        assert!(!quit_confirmed(&MessageDialogResult::No));
    }

    #[test]
    fn idle_quit_proceeds_without_a_choice() {
        assert!(quit_allowed(&Pending::default(), None));
    }

    #[test]
    fn keep_running_cancel_and_errors_stop_a_busy_quit() {
        let pending = Pending::from_health(Some(health_with_download()));

        assert!(!quit_allowed(&pending, Some(&custom("Keep running"))));
        assert!(!quit_allowed(&pending, Some(&MessageDialogResult::Cancel)));
        assert!(!quit_allowed(&pending, Some(&custom("Later"))));
        assert!(!quit_allowed(&pending, None));
    }

    #[test]
    fn quit_anyway_proceeds_with_pending_work() {
        let pending = Pending::from_health(Some(health_with_download()));

        assert!(quit_allowed(&pending, Some(&custom("Quit anyway"))));
    }
}
