#[cfg(test)]
mod tests {
    use super::{file_url, ClipboardEntry, ClipboardPlan};

    #[test]
    fn image_copy_lists_png_before_the_file_url() {
        let plan = ClipboardPlan::new(
            vec!["/tmp/Copy Me.png".to_string()],
            Some("/tmp/image.png".to_string()),
        )
        .expect("valid plan");

        assert_eq!(
            plan.entries(),
            vec![
                ClipboardEntry::Png("/tmp/image.png".to_string()),
                ClipboardEntry::FileUrl("file:///tmp/Copy%20Me.png".to_string()),
            ]
        );
    }

    #[test]
    fn video_copy_lists_only_the_file_url() {
        let plan = ClipboardPlan::new(vec!["/tmp/clip.mp4".to_string()], None).expect("valid plan");

        assert_eq!(
            plan.entries(),
            vec![ClipboardEntry::FileUrl("file:///tmp/clip.mp4".to_string())]
        );
    }

    #[test]
    fn empty_payloads_are_rejected() {
        assert!(ClipboardPlan::new(Vec::new(), None).is_err());
    }

    #[test]
    fn file_urls_escape_spaces_and_unicode() {
        assert_eq!(file_url("/tmp/a b/é.png"), "file:///tmp/a%20b/%C3%A9.png");
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn macos_pasteboard_image_plan_uses_png_and_file() {
        let plan = ClipboardPlan::new(
            vec!["/Users/me/Downloads/Temp File.png".to_string()],
            Some("/tmp/clipboard/image.png".to_string()),
        )
        .expect("valid plan");

        assert_eq!(plan.entries().len(), 2);
        assert_eq!(
            plan.entries()[0],
            ClipboardEntry::Png("/tmp/clipboard/image.png".to_string())
        );
        assert_eq!(
            plan.entries()[1],
            ClipboardEntry::FileUrl("file:///Users/me/Downloads/Temp%20File.png".to_string())
        );
    }
}
