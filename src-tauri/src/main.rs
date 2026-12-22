#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod clipboard;
mod dialogs;
mod export;
#[cfg(target_os = "macos")]
mod fps;
mod licenses;
mod picks;
mod quit;
mod secrets;
mod server;
mod settings;
mod updater;

fn main() {
    install_panic_hook();
    let builder = tauri::Builder::default();
    // LSUIElement apps can start inactive, so pull the window to the front at launch.
    // A test build stays in the background: it must not take the focus from whoever works on this Mac.
    #[cfg(all(target_os = "macos", not(feature = "e2e")))]
    let builder = builder.activate_ignoring_other_apps(true);
    #[cfg(target_os = "macos")]
    let builder = builder
        .enable_macos_default_menu(false)
        .menu(quit::build_menu);
    // Must be registered first so a second launch focuses the existing window.
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
        server::show_main(app)
    }));
    // Opens a port that controls the window. Never in a release build.
    #[cfg(feature = "e2e")]
    let builder = builder.plugin(tauri_plugin_wdio_webdriver::init());
    builder
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(server::State::default())
        .manage(updater::UpdateState::default())
        .invoke_handler(tauri::generate_handler![
            clipboard::clipboard_write,
            export::choose_export_path,
            export::choose_export_folder,
            picks::choose_media_files,
            picks::choose_media_folder,
            picks::claim_dropped_paths,
            updater::update_info,
            updater::update_check,
            updater::update_install,
            updater::update_set_auto,
            updater::update_open_release,
            server::log_client_error,
            licenses::open_third_party_licenses,
        ])
        .on_menu_event(|app, event| quit::handle_menu_event(app, event.id().as_ref()))
        .setup(|app| {
            // Bundle is LSUIElement so the sidecar stays out of the Dock.
            #[cfg(all(target_os = "macos", not(feature = "e2e")))]
            app.set_activation_policy(tauri::ActivationPolicy::Regular);
            #[cfg(target_os = "macos")]
            quit::install_terminate_guard(app.handle());
            let handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                if let Err(error) = server::boot(&handle).await {
                    server::fatal(&handle, &error);
                }
            });
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building Unplatform AI")
        .run(|app, event| match event {
            tauri::RunEvent::ExitRequested { api, .. } => server::shutdown_then_exit(app, api),
            tauri::RunEvent::Exit => server::emergency_cleanup(app),
            #[cfg(target_os = "macos")]
            tauri::RunEvent::Reopen { .. } => server::show_main(app),
            _ => {}
        });
}

/// Logs every panic to desktop.log, then keeps the default stderr output.
fn install_panic_hook() {
    let default_hook = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        server::record_panic(info);
        default_hook(info);
    }));
}
