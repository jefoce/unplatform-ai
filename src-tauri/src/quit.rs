#[cfg(target_os = "macos")]
use objc2::runtime::{AnyObject, Sel};
use tauri::{AppHandle, Wry};

const QUIT_MENU_ID: &str = "app-quit";

fn handle_menu_event_with<F: FnOnce()>(id: &str, on_quit: F) {
    if id == QUIT_MENU_ID {
        on_quit();
    }
}

/// Routes the custom macOS Quit menu item to the shared quit guard.
pub(crate) fn handle_menu_event(app: &AppHandle<Wry>, id: &str) {
    handle_menu_event_with(id, || {
        crate::server::start_guarded_quit(app);
    });
}

#[cfg(target_os = "macos")]
use std::sync::OnceLock;

#[cfg(target_os = "macos")]
static APP_HANDLE: OnceLock<AppHandle<Wry>> = OnceLock::new();

#[cfg(target_os = "macos")]
pub(crate) fn build_menu(app: &AppHandle<Wry>) -> tauri::Result<tauri::menu::Menu<Wry>> {
    use tauri::menu::{AboutMetadata, MenuBuilder, MenuItem, SubmenuBuilder, WINDOW_SUBMENU_ID};

    let pkg = app.package_info();
    let config = app.config();
    let about = AboutMetadata {
        name: Some(pkg.name.clone()),
        version: Some(pkg.version.to_string()),
        copyright: config.bundle.copyright.clone(),
        authors: config.bundle.publisher.clone().map(|p| vec![p]),
        ..Default::default()
    };
    let quit_item = MenuItem::with_id(
        app,
        QUIT_MENU_ID,
        format!("Quit {}", pkg.name),
        true,
        Some("CmdOrCtrl+Q"),
    )?;
    let app_menu = SubmenuBuilder::new(app, pkg.name.clone())
        .about(Some(about))
        .separator()
        .services()
        .separator()
        .hide()
        .hide_others()
        .show_all()
        .separator()
        .item(&quit_item)
        .build()?;
    let edit_menu = SubmenuBuilder::new(app, "Edit")
        .undo()
        .redo()
        .separator()
        .cut()
        .copy()
        .paste()
        .select_all()
        .build()?;
    let window_menu = SubmenuBuilder::with_id(app, WINDOW_SUBMENU_ID, "Window")
        .minimize()
        .maximize()
        .separator()
        .fullscreen()
        .separator()
        .close_window()
        .separator()
        .bring_all_to_front()
        .build()?;

    MenuBuilder::new(app)
        .item(&app_menu)
        .item(&edit_menu)
        .item(&window_menu)
        .build()
}

#[cfg(any(target_os = "macos", test))]
const NS_TERMINATE_CANCEL: isize = 0;
#[cfg(any(target_os = "macos", test))]
const NS_TERMINATE_NOW: isize = 1;

#[cfg(any(target_os = "macos", test))]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum TerminateDecision {
    Allow,
    Cancel,
    Guard,
}

#[cfg(any(target_os = "macos", test))]
impl TerminateDecision {
    fn reply(self) -> isize {
        match self {
            Self::Allow => NS_TERMINATE_NOW,
            Self::Cancel | Self::Guard => NS_TERMINATE_CANCEL,
        }
    }

    fn starts_guard(self) -> bool {
        matches!(self, Self::Guard)
    }
}

#[cfg(any(target_os = "macos", test))]
fn terminate_decision(is_exiting: bool, is_shutting_down: bool) -> TerminateDecision {
    if is_exiting {
        return TerminateDecision::Allow;
    }
    if is_shutting_down {
        return TerminateDecision::Cancel;
    }
    TerminateDecision::Guard
}

#[cfg(target_os = "macos")]
pub(crate) fn install_terminate_guard(app: &AppHandle<Wry>) {
    let _ = APP_HANDLE.set(app.clone());
    install_should_terminate();
}

#[cfg(target_os = "macos")]
fn install_should_terminate() {
    use objc2::{
        ffi::{
            class_addMethod, class_getInstanceMethod, method_setImplementation, object_getClass,
        },
        msg_send,
        runtime::{AnyClass, Imp},
    };
    use std::mem::transmute;

    let Some(ns_application) = AnyClass::get(c"NSApplication") else {
        return;
    };

    // SAFETY: tao creates NSApplication and its delegate before Tauri runs setup hooks.
    unsafe {
        let shared: *mut AnyObject = msg_send![ns_application, sharedApplication];
        if shared.is_null() {
            return;
        }
        let delegate: *mut AnyObject = msg_send![&*shared, delegate];
        if delegate.is_null() {
            return;
        }
        let delegate_class = object_getClass(delegate) as *mut AnyClass;
        let selector = Sel::register(c"applicationShouldTerminate:");
        let implementation: Imp = transmute::<
            unsafe extern "C-unwind" fn(&mut AnyObject, Sel, *mut AnyObject) -> isize,
            Imp,
        >(application_should_terminate);
        if class_addMethod(delegate_class, selector, implementation, c"q@:@".as_ptr()).as_bool() {
            return;
        }
        let method = class_getInstanceMethod(delegate_class, selector);
        if !method.is_null() {
            let _ = method_setImplementation(method, implementation);
        }
    }
}

#[cfg(target_os = "macos")]
unsafe extern "C-unwind" fn application_should_terminate(
    _this: &mut AnyObject,
    _cmd: Sel,
    _sender: *mut AnyObject,
) -> isize {
    use std::sync::atomic::Ordering;
    use tauri::Manager;

    let Some(handle) = APP_HANDLE.get() else {
        return NS_TERMINATE_CANCEL;
    };
    let state = handle.state::<crate::server::State>();
    let decision = terminate_decision(
        state.exiting.load(Ordering::Relaxed),
        state.shutting_down.load(Ordering::SeqCst),
    );

    if decision.starts_guard() {
        let app = handle.clone();
        tauri::async_runtime::spawn(async move {
            crate::server::start_guarded_quit(&app);
        });
    }

    decision.reply()
}

#[cfg(test)]
mod tests {
    use super::{
        handle_menu_event_with, terminate_decision, TerminateDecision, NS_TERMINATE_CANCEL,
        NS_TERMINATE_NOW, QUIT_MENU_ID,
    };
    use std::cell::Cell;

    #[test]
    fn quit_menu_id_starts_the_guard_and_other_ids_do_not() {
        let starts = Cell::new(0);

        handle_menu_event_with(QUIT_MENU_ID, || {
            starts.set(starts.get() + 1);
        });
        assert_eq!(starts.get(), 1);

        handle_menu_event_with("edit-copy", || {
            starts.set(starts.get() + 1);
        });
        assert_eq!(starts.get(), 1);
    }

    #[test]
    fn terminate_decision_replies_and_guards() {
        let exiting = terminate_decision(true, false);
        assert_eq!(exiting, TerminateDecision::Allow);
        assert_eq!(exiting.reply(), NS_TERMINATE_NOW);
        assert!(!exiting.starts_guard());

        let shutting_down = terminate_decision(false, true);
        assert_eq!(shutting_down, TerminateDecision::Cancel);
        assert_eq!(shutting_down.reply(), NS_TERMINATE_CANCEL);
        assert!(!shutting_down.starts_guard());

        let idle = terminate_decision(false, false);
        assert_eq!(idle, TerminateDecision::Guard);
        assert_eq!(idle.reply(), NS_TERMINATE_CANCEL);
        assert!(idle.starts_guard());
    }
}
