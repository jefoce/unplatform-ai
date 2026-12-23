use crate::dialogs;
use crate::export::{register_parent, usable_path, NATIVE_PICKS_ROUTE, UNUSABLE_PATH};
use crate::server::State;
use serde_json::json;
use std::path::PathBuf;
use tauri::{AppHandle, Manager, Wry};
use tauri_plugin_dialog::{DialogExt, FilePath};

/// Registers picked paths with the sidecar before the webview may link them.
fn register_native_picks(app: &AppHandle<Wry>, paths: &[String]) -> Result<(), String> {
    if paths.is_empty() {
        return Ok(());
    }

    register_parent(app, NATIVE_PICKS_ROUTE, json!({ "paths": paths }))
}

/// Opens the media file dialog and registers the chosen paths.
#[tauri::command]
pub async fn choose_media_files(
    app: AppHandle<Wry>,
    extensions: Vec<String>,
    multiple: bool,
) -> Result<Option<Vec<String>>, String> {
    let mut dialog = app.dialog().file();

    if !extensions.is_empty() {
        let extension_refs: Vec<&str> = extensions.iter().map(String::as_str).collect();
        dialog = dialog.add_filter("Media", &extension_refs);
    }

    let chosen = match dialogs::test_answer() {
        Some(paths) if paths.is_empty() => None,
        Some(paths) => Some(paths.into_iter().map(FilePath::Path).collect()),
        None if multiple => dialog.blocking_pick_files(),
        None => dialog.blocking_pick_file().map(|file| vec![file]),
    };

    let Some(files) = chosen else {
        return Ok(None);
    };

    let paths = files
        .into_iter()
        .map(|file| {
            let path = file.as_path().ok_or_else(|| UNUSABLE_PATH.to_string())?;
            usable_path(path)
        })
        .collect::<Result<Vec<String>, String>>()?;

    register_native_picks(&app, &paths)?;

    Ok(Some(paths))
}

/// Opens the folder dialog and registers the chosen folder.
#[tauri::command]
pub async fn choose_media_folder(app: AppHandle<Wry>) -> Result<Option<String>, String> {
    let chosen = dialogs::pick_folder(&app);

    let Some(folder) = chosen else {
        return Ok(None);
    };

    let path = folder.as_path().ok_or_else(|| UNUSABLE_PATH.to_string())?;
    let target = usable_path(path)?;

    register_native_picks(&app, std::slice::from_ref(&target))?;

    Ok(Some(target))
}

/// Keeps only the last OS drop until the webview claims it.
pub(crate) fn remember_dropped_paths(state: &State, paths: Vec<PathBuf>) {
    *state.dropped_paths.lock().unwrap() = Some(paths);
}

/// Takes the stored drop, converts it to strings and runs the registration step.
pub(crate) fn claim_dropped_paths_with<F>(
    state: &State,
    register: F,
) -> Result<Vec<String>, String>
where
    F: FnOnce(&[String]) -> Result<(), String>,
{
    let stored = state
        .dropped_paths
        .lock()
        .unwrap()
        .take()
        .unwrap_or_default();

    let paths = stored
        .iter()
        .map(|path| usable_path(path))
        .collect::<Result<Vec<String>, String>>()?;

    if !paths.is_empty() {
        register(&paths)?;
    }

    Ok(paths)
}

/// Claims the last OS drop once and registers the paths with the sidecar.
#[tauri::command]
pub async fn claim_dropped_paths(app: AppHandle<Wry>) -> Result<Vec<String>, String> {
    let state = app.state::<State>();

    claim_dropped_paths_with(&state, |paths| register_native_picks(&app, paths))
}
