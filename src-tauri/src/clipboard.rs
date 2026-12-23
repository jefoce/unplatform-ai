#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum ClipboardEntry {
    Png(String),
    FileUrl(String),
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct ClipboardPlan {
    files: Vec<String>,
    png_path: Option<String>,
}

impl ClipboardPlan {
    pub(crate) fn new(files: Vec<String>, png_path: Option<String>) -> Result<Self, String> {
        let files: Vec<String> = files
            .into_iter()
            .filter(|file| !file.trim().is_empty())
            .collect();
        let png_path = png_path.filter(|path| !path.trim().is_empty());

        if files.is_empty() && png_path.is_none() {
            return Err("Nothing to copy".to_string());
        }

        Ok(Self { files, png_path })
    }

    pub(crate) fn entries(&self) -> Vec<ClipboardEntry> {
        let mut entries = Vec::new();

        if let Some(png) = &self.png_path {
            entries.push(ClipboardEntry::Png(png.clone()));
        }

        for file in &self.files {
            entries.push(ClipboardEntry::FileUrl(file_url(file)));
        }

        entries
    }
}

fn is_url_path_byte(byte: u8) -> bool {
    byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'.' | b'_' | b'~' | b'/' | b':')
}

pub(crate) fn file_url(path: &str) -> String {
    let normalized = path.replace('\\', "/");
    let mut out = String::from("file://");

    if !normalized.starts_with('/') {
        out.push('/');
    }

    for byte in normalized.bytes() {
        if is_url_path_byte(byte) {
            out.push(char::from(byte));
        } else {
            out.push_str(&format!("%{byte:02X}"));
        }
    }

    out
}

#[tauri::command]
pub(crate) fn clipboard_write(files: Vec<String>, png_path: Option<String>) -> Result<(), String> {
    let plan = ClipboardPlan::new(files, png_path)?;

    write_plan(&plan)
}

#[cfg(target_os = "macos")]
fn write_plan(plan: &ClipboardPlan) -> Result<(), String> {
    use objc2_app_kit::{NSPasteboard, NSPasteboardTypeFileURL, NSPasteboardTypePNG};
    use objc2_foundation::{NSData, NSString};

    let pasteboard = NSPasteboard::generalPasteboard();
    pasteboard.clearContents();

    for entry in plan.entries() {
        match entry {
            ClipboardEntry::Png(path) => {
                let bytes =
                    std::fs::read(&path).map_err(|_| "Could not read the image".to_string())?;
                let data =
                    unsafe { NSData::dataWithBytes_length(bytes.as_ptr().cast(), bytes.len()) };
                let accepted =
                    pasteboard.setData_forType(Some(&data), unsafe { NSPasteboardTypePNG });

                if !accepted {
                    return Err("The clipboard rejected the image".to_string());
                }
            }
            ClipboardEntry::FileUrl(url) => {
                let text = NSString::from_str(&url);
                let accepted =
                    pasteboard.setString_forType(&text, unsafe { NSPasteboardTypeFileURL });

                if !accepted {
                    return Err("The clipboard rejected the file".to_string());
                }
            }
        }
    }

    Ok(())
}

#[cfg(target_os = "windows")]
fn write_plan(plan: &ClipboardPlan) -> Result<(), String> {
    use std::mem::size_of;
    use std::ptr::{copy_nonoverlapping, null_mut};

    use windows_sys::Win32::Foundation::GlobalFree;
    use windows_sys::Win32::System::DataExchange::{
        CloseClipboard, EmptyClipboard, OpenClipboard, RegisterClipboardFormatW, SetClipboardData,
    };
    use windows_sys::Win32::System::Memory::{
        GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE,
    };
    use windows_sys::Win32::System::Ole::CF_HDROP;
    use windows_sys::Win32::UI::Shell::DROPFILES;

    fn alloc_global(bytes: &[u8]) -> Result<*mut core::ffi::c_void, String> {
        let handle = unsafe { GlobalAlloc(GMEM_MOVEABLE, bytes.len()) };

        if handle.is_null() {
            return Err("Could not allocate clipboard memory".to_string());
        }

        let ptr = unsafe { GlobalLock(handle) };

        if ptr.is_null() {
            unsafe {
                GlobalFree(handle);
            }

            return Err("Could not lock clipboard memory".to_string());
        }

        unsafe {
            copy_nonoverlapping(bytes.as_ptr(), ptr.cast::<u8>(), bytes.len());
            GlobalUnlock(handle);
        }

        Ok(handle)
    }

    let png_path = plan.entries().into_iter().find_map(|entry| match entry {
        ClipboardEntry::Png(path) => Some(path),
        ClipboardEntry::FileUrl(_) => None,
    });
    let mut drop_bytes: Option<Vec<u8>> = None;

    if !plan.files.is_empty() {
        let mut wide: Vec<u16> = Vec::new();

        for file in &plan.files {
            wide.extend(file.encode_utf16());
            wide.push(0);
        }

        wide.push(0);

        let mut header = DROPFILES::default();
        header.pFiles = size_of::<DROPFILES>() as u32;
        header.fWide = 1;

        let header_bytes = unsafe {
            std::slice::from_raw_parts(
                (&header as *const DROPFILES).cast::<u8>(),
                size_of::<DROPFILES>(),
            )
        };
        let wide_bytes = unsafe {
            std::slice::from_raw_parts(wide.as_ptr().cast::<u8>(), wide.len() * size_of::<u16>())
        };
        let mut bytes = Vec::with_capacity(header_bytes.len() + wide_bytes.len());
        bytes.extend_from_slice(header_bytes);
        bytes.extend_from_slice(wide_bytes);
        drop_bytes = Some(bytes);
    }

    if unsafe { OpenClipboard(null_mut()) } == 0 {
        return Err("Clipboard is busy".to_string());
    }

    let result = (|| -> Result<(), String> {
        if unsafe { EmptyClipboard() } == 0 {
            return Err("Could not clear the clipboard".to_string());
        }

        if let Some(bytes) = drop_bytes {
            let handle = alloc_global(&bytes)?;

            if unsafe { SetClipboardData(u32::from(CF_HDROP), handle) }.is_null() {
                unsafe {
                    GlobalFree(handle);
                }

                return Err("The clipboard rejected the file".to_string());
            }
        }

        if let Some(path) = png_path {
            let bytes = std::fs::read(&path).map_err(|_| "Could not read the image".to_string())?;
            let format_name: Vec<u16> = "PNG".encode_utf16().chain(std::iter::once(0)).collect();
            let format = unsafe { RegisterClipboardFormatW(format_name.as_ptr()) };

            if format == 0 {
                return Err("The clipboard rejected the image".to_string());
            }

            let handle = alloc_global(&bytes)?;

            if unsafe { SetClipboardData(format, handle) }.is_null() {
                unsafe {
                    GlobalFree(handle);
                }

                return Err("The clipboard rejected the image".to_string());
            }
        }

        Ok(())
    })();

    unsafe {
        CloseClipboard();
    }

    result
}

#[cfg(target_os = "linux")]
fn write_plan(plan: &ClipboardPlan) -> Result<(), String> {
    use gtk::{gdk, Clipboard, SelectionData, TargetEntry, TargetFlags};

    let entries = plan.entries();
    let mut png: Option<Vec<u8>> = None;
    let mut uris = Vec::new();

    for entry in entries {
        match entry {
            ClipboardEntry::Png(path) => {
                png =
                    Some(std::fs::read(&path).map_err(|_| "Could not read the image".to_string())?);
            }
            ClipboardEntry::FileUrl(url) => {
                uris.push(url);
            }
        }
    }

    let uri_bytes = if uris.is_empty() {
        None
    } else {
        let mut text = uris.join("\r\n");
        text.push_str("\r\n");
        Some(text.into_bytes())
    };

    let mut targets = Vec::new();

    if png.is_some() {
        targets.push(TargetEntry::new("image/png", TargetFlags::empty(), 0));
    }

    if uri_bytes.is_some() {
        targets.push(TargetEntry::new("text/uri-list", TargetFlags::empty(), 1));
    }

    let clipboard = Clipboard::get(&gdk::SELECTION_CLIPBOARD);
    let png_atom = gdk::Atom::intern("image/png");
    let uri_atom = gdk::Atom::intern("text/uri-list");
    let accepted = clipboard.set_with_data(
        &targets,
        move |_clipboard, data: &SelectionData, info| match info {
            0 => {
                if let Some(bytes) = &png {
                    data.set(&png_atom, 8, bytes);
                }
            }
            1 => {
                if let Some(bytes) = &uri_bytes {
                    data.set(&uri_atom, 8, bytes);
                }
            }
            _ => {}
        },
    );

    if !accepted {
        return Err("Clipboard is busy".to_string());
    }

    Ok(())
}

#[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
fn write_plan(_plan: &ClipboardPlan) -> Result<(), String> {
    Err("Copy is not supported on this platform".to_string())
}

#[cfg(test)]
mod tests {
    use super::{file_url, ClipboardEntry, ClipboardPlan};

    #[test]
    fn png_image_plan_lists_png_and_file_url() {
        let plan = ClipboardPlan::new(
            vec!["/tmp/Copy Me.png".to_string()],
            Some("/tmp/image.png".to_string()),
        )
        .unwrap();

        assert_eq!(
            plan.entries(),
            vec![
                ClipboardEntry::Png("/tmp/image.png".to_string()),
                ClipboardEntry::FileUrl("file:///tmp/Copy%20Me.png".to_string()),
            ]
        );
    }

    #[test]
    fn video_plan_lists_only_the_file_url() {
        let plan = ClipboardPlan::new(vec!["/tmp/clip.mp4".to_string()], None).unwrap();

        assert_eq!(
            plan.entries(),
            vec![ClipboardEntry::FileUrl("file:///tmp/clip.mp4".to_string())]
        );
    }

    #[test]
    fn file_url_percent_encodes_spaces_and_unicode() {
        assert_eq!(file_url("/tmp/a b/é.png"), "file:///tmp/a%20b/%C3%A9.png");
    }

    #[test]
    fn empty_plan_is_rejected() {
        assert!(ClipboardPlan::new(vec![], None).is_err());
        assert!(ClipboardPlan::new(vec!["  ".to_string()], Some(String::new())).is_err());
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn macos_pasteboard_items_keep_png_before_the_file() {
        use std::path::Path;

        let plan = ClipboardPlan::new(
            vec!["/tmp/Copy Me.png".to_string()],
            Some("/tmp/image.png".to_string()),
        )
        .unwrap();
        let entries = plan.entries();

        assert!(matches!(entries.first(), Some(ClipboardEntry::Png(_))));
        assert!(matches!(entries.get(1), Some(ClipboardEntry::FileUrl(_))));
        assert!(Path::new("/tmp/Copy Me.png").is_absolute());
    }
}
