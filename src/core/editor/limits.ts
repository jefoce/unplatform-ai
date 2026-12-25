/** Timeline clips in one project. Every open clip of an export costs memory. */
export const EDITOR_CLIPS_MAX = 50

/** Timeline tracks per kind. */
export const EDITOR_TRACKS_MAX = 8

/** Length of a timeline project. Titles and moving settings cost time and memory per frame. */
export const EDITOR_PROJECT_MAX_SEC = 3600

/** Ids of clips and tracks. The editor makes 36 characters. */
export const EDITOR_ID_MAX_CHARS = 100

/** Captions in one clip and in one project. */
export const EDITOR_CLIP_CUES_MAX = 2000
export const EDITOR_PROJECT_CUES_MAX = 6000

/** One stored project. With the longest title lists it still fits into one request. */
export const EDITOR_PROJECT_MAX_BYTES = 8 * 1024 * 1024

/** One project, preview or export request. Titles list a picture for every frame that moves. */
export const EDITOR_MAX_BODY_BYTES = 16 * 1024 * 1024

/** Different title pictures in one render, and frames of titles that move. */
export const EDITOR_TITLE_PICTURES_MAX = 20_000
export const EDITOR_TITLE_FRAMES_MAX = 240_000

/** One drawn title. */
export const EDITOR_TITLE_MAX_BYTES = 32 * 1024 * 1024
export const EDITOR_TITLE_MAX_EDGE = 4128

/** Disk space for drawn titles. They are kept for a day. */
export const EDITOR_TITLE_CACHE_MAX_BYTES = 2 * 1024 * 1024 * 1024

/** Finished GIF, MOV and WAV exports that can still be saved again. */
export const EDITOR_EXPORT_FILES_KEPT = 3
