//! File dialogs, with scripted answers in e2e builds. A test cannot click a native dialog.
use std::path::PathBuf;
use tauri::{AppHandle, Wry};
use tauri_plugin_dialog::{DialogExt, FilePath};

/// The scripted answer for the next dialog. `None` opens the real one, an empty list is a cancel.
#[cfg(not(feature = "e2e"))]
pub(crate) fn test_answer() -> Option<Vec<PathBuf>> {
    None
}

/// Reads the answer from the JSON file in `APP_TEST_ANSWERS` and removes it, so it counts once:
/// `{"paths": ["/a.png"]}` or `{"cancel": true}`.
#[cfg(feature = "e2e")]
pub(crate) fn test_answer() -> Option<Vec<PathBuf>> {
    take_answer(std::path::Path::new(&std::env::var_os("APP_TEST_ANSWERS")?))
}

#[cfg(any(feature = "e2e", test))]
fn take_answer(file: &std::path::Path) -> Option<Vec<PathBuf>> {
    #[derive(serde::Deserialize)]
    struct Answer {
        #[serde(default)]
        paths: Vec<PathBuf>,
        #[serde(default)]
        cancel: bool,
    }

    let data = std::fs::read(file).ok()?;
    let _ = std::fs::remove_file(file);
    let answer: Answer = serde_json::from_slice(&data).ok()?;
    if answer.cancel {
        return Some(Vec::new());
    }
    (!answer.paths.is_empty()).then_some(answer.paths)
}

/// Opens the folder dialog, or takes the scripted answer.
pub(crate) fn pick_folder(app: &AppHandle<Wry>) -> Option<FilePath> {
    match test_answer() {
        Some(paths) => paths.into_iter().next().map(FilePath::Path),
        None => app.dialog().file().blocking_pick_folder(),
    }
}

#[cfg(test)]
mod tests {
    use super::take_answer;
    use std::path::PathBuf;

    #[test]
    fn an_answer_counts_once() {
        let file = std::env::temp_dir().join(format!("upai-answer-{}.json", std::process::id()));

        std::fs::write(&file, r#"{"paths":["/a.png","/b.png"]}"#).unwrap();
        assert_eq!(
            take_answer(&file),
            Some(vec![PathBuf::from("/a.png"), PathBuf::from("/b.png")])
        );
        assert_eq!(take_answer(&file), None);

        std::fs::write(&file, r#"{"cancel":true}"#).unwrap();
        assert_eq!(take_answer(&file), Some(Vec::new()));

        std::fs::write(&file, "{}").unwrap();
        assert_eq!(take_answer(&file), None);
    }
}
