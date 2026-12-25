import { fastTiming } from './fast-timing-gate.ts'

/**
 * Active video generations. Image uses IMAGE_MAX_ACTIVE.
 * E2E runs more at once so one shard cannot saturate the cap.
 */
export const MAX_ACTIVE_JOBS = fastTiming({ name: 'MAX_ACTIVE_JOBS', normal: 4, fast: 128 })

/**
 * Active image generations, counted apart from video.
 */
export const IMAGE_MAX_ACTIVE = fastTiming({ name: 'IMAGE_MAX_ACTIVE', normal: 4, fast: 128 })

/**
 * Records one submit queue runs at once.
 */
export const SUBMIT_QUEUE_CONCURRENCY = 2

/**
 * Built-in tool jobs that run at once.
 * One worker holds one runtime.
 */
export const TOOL_LOCAL_PARALLEL = 1

/**
 * Longest one synchronous click segmentation may run.
 */
export const TOOL_SEGMENT_TIMEOUT_MS = 2_000

/**
 * Progress poll interval for one running tool.
 */
export const TOOL_RUN_POLL_MS = fastTiming({
  name: 'TOOL_RUN_POLL',
  normal: 750,
  fast: 250,
})

/**
 * Longest a delete waits for a tool cancel to be acknowledged and the run to settle.
 */
export const TOOL_CANCEL_WAIT_MS = fastTiming({ name: 'TOOL_CANCEL', normal: 10_000, fast: 1_000 })

/**
 * SAM 2.1 tiny takes a square 1024 px tensor.
 */
export const SEGMENT_MODEL_SIDE_PX = 1024

/**
 * Image embeddings kept for repeated clicks on the same file, bounded by bytes.
 */
export const SEGMENT_EMBEDDING_CACHE_BYTES = 134_217_728

/**
 * Brush radius bounds in image pixels.
 */
export const MASK_BRUSH_MIN_RADIUS_PX = 1
export const MASK_BRUSH_MAX_RADIUS_PX = 512

/**
 * Most masks one image version stores.
 */
export const MASK_LIMIT = 8

/**
 * Brush stamps kept in the raster cache.
 */
export const MASK_STAMP_CACHE_LIMIT = 24

/**
 * Largest grow or shrink radius in pixels.
 */
export const MASK_GROW_MAX_PX = 32

/** Delay before the mask set is written back to its version. */
export const MASK_SAVE_DEBOUNCE_MS = 600

/** Version mask sets kept in memory while the editor switches versions. */
export const MASK_SET_CACHE_LIMIT = 4

/** Poll interval while a mask run waits for its result. */
export const MASK_RUN_POLL_MS = 800

/** Smallest pointer drag that becomes a segment box. */
export const MASK_SEGMENT_DRAG_PX = 4

/**
 * Largest feather radius in pixels.
 */
export const MASK_FEATHER_MAX_PX = 32

/**
 * Soft edge used when a mask result is composited back.
 */
export const MASK_COMPOSITE_FEATHER_PX = 3

/**
 * Border mix band: three percent of the region short side, at least 16 px
 * and never wider than the safe margin.
 */
export const MASK_BAND = { ratio: 0.03, minPx: 16 } as const

/**
 * Defocus-aware Natural border tile size, blur radius and band cap.
 */
export const MASK_DOF = { tilePx: 8, blurPx: 2, bandScale: 3, depthEdge: 0.08 } as const

/**
 * Natural band tone match: box blur radius and share of the low-frequency difference.
 */
export const MASK_TONE = { blurPx: 8, strength: 0.5 } as const

/**
 * Light spill repair: cell size, reach, weight window and fit constants.
 */
export const MASK_LIGHT = {
  cell: 360,
  reach: 0.18,
  reachMask: 0.55,
  window: 0.055,
  eps: 0.0025,
  dead: 1.5,
  ramp: 0.028,
  close: 0.011,
  hf: 14,
  object: 100,
  gate: 6,
} as const

/**
 * Natural last-resort ring repair: mean Lab gradient excess over the source
 * in a 5 px edge ring. Measured 0 to 0.005 on the five fixtures.
 * Above 0.25 the ring is repaired with a 2 px feather.
 */
export const MASK_RING_REPAIR = { threshold: 0.25, ringPx: 5, featherPx: 2 } as const

/**
 * Minimum surrounding context of a cropped mask request, as a fraction of the
 * region side on each side. A 80x70 crop gains 20x18 px per side.
 */
export const MASK_AREA_CONTEXT = 0.25

/**
 * Guide color match: Reinhard strength and the ring band outside an area.
 */
export const MASK_COLOR_MATCH_STRENGTH = 0.7
export const MASK_COLOR_MATCH_RING_PX = 24
export const MASK_COLOR_MATCH_MIN_RING_PX = 500

/**
 * Mask region deltas kept for undo.
 */
export const MASK_UNDO_STEPS = 50

/**
 * Upscale input tile side in pixels.
 */
export const UPSCALE_TILE_PX = 512

/**
 * Overlap between neighbouring upscale tiles in pixels.
 */
export const UPSCALE_TILE_OVERLAP_PX = 32

/**
 * Matting input side for a model whose input height or width is symbolic.
 * A fixed input shape comes from the session.
 */
export const MATTING_DYNAMIC_SIDE_PX = 1024

/**
 * Alpha cut point for the hard edge mode.
 */
export const MATTING_ALPHA_THRESHOLD = 0.5

/**
 * Long side cap for a blur preview render in pixels.
 */
export const BLUR_PREVIEW_MAX_SIDE_PX = 1024

/**
 * High Detail runs the depth model at this multiple of its standard input side.
 */
export const DEPTH_MAP_HIGH_INPUT_SCALE = 2

/**
 * Side of the face restorer and colorizer crops in pixels.
 */
export const RESTORE_MODEL_SIDE_PX = 512

/**
 * Fixed NAFNet SIDD input side, measured from the installed ONNX file.
 */
export const RESTORE_DENOISE_MODEL_SIDE_PX = 256

/**
 * Overlap between neighbouring denoise tiles in pixels.
 */
export const RESTORE_DENOISE_OVERLAP_PX = 16

/**
 * Long side cap for face detection in pixels.
 */
export const RESTORE_FACE_DETECT_MAX_SIDE_PX = 1280

/**
 * Faces smaller than this side stay untouched.
 */
export const RESTORE_FACE_MIN_PX = 32

/**
 * Mask shrink radius before the face paste, in pixels.
 */
export const RESTORE_FACE_ERODE_PX = 8

/**
 * Mask blur radius after the shrink, in pixels.
 */
export const RESTORE_FACE_FEATHER_PX = 12

/**
 * Thumbnail side the colorize gray gate reads.
 */
export const RESTORE_COLOR_THUMB_PX = 64

/**
 * Highest output frame rate a smooth motion row offers.
 */
export const SMOOTH_MOTION_MAX_FPS = 120

/**
 * Thumbnail side the scene cut compares.
 */
export const SMOOTH_MOTION_THUMB_PX = 64

/**
 * Mean gray level difference that starts a new scene.
 */
export const SMOOTH_MOTION_SCENE_CUT_LEVELS = 40

/**
 * Long side above which in-betweens process at half size.
 */
export const SMOOTH_MOTION_HD_LONG_SIDE_PX = 1920

/**
 * Loaded ONNX models kept in the pool. Supported range is 2 to 5.
 */
export const MODEL_POOL_MAX = 3

/**
 * Idle time after which a pooled ONNX model unloads.
 */
export const MODEL_POOL_IDLE_MS = 5 * 60_000

/**
 * Ids accepted in one history ids filter or reference plan.
 */
export const MAX_IDS = 100
export const MAX_INLINE_MEDIA_MB = 50
export const MAX_REQUEST_MB = 64

/** One JSON request body, checked from the header and while it streams. */
export const MAX_JSON_BODY_BYTES = 1024 * 1024

/** One multipart upload, per file and per request. */
export const MAX_UPLOAD_BYTES = MAX_REQUEST_MB * 1024 * 1024

/** Files accepted in one multipart upload. */
export const MAX_UPLOAD_FILES = 20

/** Largest base64 payload accepted before decode, from the upload byte cap. */
export const MAX_PROVIDER_B64_CHARS = Math.ceil((MAX_UPLOAD_BYTES * 4) / 3)

/** Largest image output accepted per image in one response. */
export const IMAGE_OUTPUT_MAX_BYTES = 48 * 1024 * 1024

/** Space kept for the JSON body and prompt around inline media. */
export const REQUEST_RESERVE_MB = 1

export const POLL_INTERVAL_MS = fastTiming({
  name: 'POLL_INTERVAL',
  normal: 8000,
  fast: 500,
})

export const POLL_PARALLEL = 3
export const MAX_JOB_AGE_MIN = 360
export const MAX_DOWNLOAD_RETRIES = 5
export const MAX_DOWNLOADS = 2

/** Pause before a viewer autoplays the current item, so quick switches load nothing. */
export const AUTOPLAY_DELAY_MS = 500

export const HISTORY_PAGE_SIZE = 20
export const HISTORY_MAX_PAGE_SIZE = 50

export const HISTORY_POLL_MS = fastTiming({
  name: 'HISTORY_POLL',
  normal: 4000,
  fast: 500,
})

/**
 * Baseline floor between live progress store updates.
 */
export const LIVE_PROGRESS_INTERVAL_MS = 250

/** Favorite ids kept so a slow poll cannot revert a recent pick. */
export const MAX_FAVORITE_EPOCHS = 1000

/** How long a finished video may keep polling for its poster. */
export const PREVIEW_GRACE_MS = 30_000

/**
 * Slower history tick while the page is hidden.
 */
export const HIDDEN_POLL_MS = 15_000
export const HISTORY_SCROLL_DELAY_MS = 300
export const HISTORY_BATCH_MAX = 200
export const DOWNLOAD_STAGGER_MS = 300
export const CREDITS_POLL_MS = 60000

/**
 * How often the active generation ids are persisted for the next start.
 */
export const ACTIVE_GENERATIONS_WRITE_MS = 60_000

/** Follow-up credits refresh after a job finishes, once provider billing settles. */
export const CREDITS_SETTLE_MS = 15_000

/** Fresh credits fetch offsets from the settle moment. Each new settle restarts it. */
export const CREDITS_FOLLOWUP_DELAYS_MS = [0, CREDITS_SETTLE_MS, 45_000, 120_000] as const

/** A settled record older than this no longer triggers a credits refresh. */
export const CREDITS_SETTLE_WINDOW_MS = 120_000

/** Focus or tab-visible refresh only when the last credits fetch is older than this. */
export const CREDITS_FOCUS_STALE_MS = 30_000

/**
 * Two provider failures inside this window mark a model as failing.
 */
export const PROVIDER_FAILING_WINDOW_MS = 60 * 60_000
export const UPDATE_CHECK_DELAY_MS = 15000
export const UPDATE_CHECK_INTERVAL_MS = 43200000

export const LOW_RES_MIN_PX = 300

/**
 * User image decode cap and the largest output side the encoders store.
 */
export const [MAX_IMAGE_PIXELS, ENCODER_MAX_SIDE_PX] = [268_435_456, 65_535]

/**
 * Largest Clean up source. Its pixel cap is the product of both sides.
 */
export const CLEAN_UP_MAX_SIZE = { width: 5152, height: 2880 } as const

/**
 * Green used behind a video matte.
 * Values are red, green and blue bytes.
 */
export const GREEN_SCREEN_RGB = [0, 255, 0] as const

/**
 * Matte alpha below this becomes pure green.
 * It keeps a low matte edge from tinting the background.
 */
export const GREEN_SCREEN_ALPHA_MIN = 32

export const FLATTEN_BACKGROUND = '#ffffff'
export const FLATTEN_LIGHT = '#1c1e20'
export const FLATTEN_LUMINANCE = 0.6

/** Long side cap for reference images before the per-model limit. */
export const IMAGE_MAX_SIDE_PX = 4096

/** App cap per encoded image, in MB. Model limits can be lower. */
export const IMAGE_MAX_ENCODED_MB = 8

/** One ladder for the whole request: side and JPEG quality per step. */
export const IMAGE_STEPS = [
  { maxSidePx: 4096, jpegQuality: 95 },
  { maxSidePx: 4096, jpegQuality: 90 },
  { maxSidePx: 3072, jpegQuality: 88 },
  { maxSidePx: 2048, jpegQuality: 85 },
  { maxSidePx: 1536, jpegQuality: 80 },
] as const

/**
 * Image workspace: image count ceiling, call fan-out, masonry and reference bounds.
 */
export const IMAGE_COUNT_MAX = 4

/** Largest image count a stored record can hold from older versions. */
export const IMAGE_RECORD_COUNT_MAX = 10
export const IMAGE_SUBMIT_PARALLEL = 2
export const IMAGE_GRID_GAP = 4

/**
 * Island offset from the top edge and its surface height, in px.
 */
export const IMAGE_ISLAND_TOP_PX = 8
export const IMAGE_ISLAND_HEIGHT_PX = 48

export const HISTORY_GRID_GAP = 12
export const IMAGE_ROW_MAX_HEIGHT = 640

/** Shortest masonry row. Shorter justified rows crop the tile instead. */
export const IMAGE_ROW_MIN_HEIGHT = 150

/** Tiles shorter than this use compact card actions. */
export const CARD_COMPACT_HEIGHT = 220

export const IMAGE_ROW_OVERSCAN = 2
export const IMAGE_REFERENCE_MAX = 16
export const IMAGE_REFERENCE_MAX_SIDE_PX = 2048
export const IMAGE_REFERENCE_MAX_MB = 5

export const CREDIT_WARN_USD = 2
export const CREDIT_DANGER_USD = 0.5

export const ZOOM_STEPS = 6
export const ZOOM_DEFAULT = 5

export const THUMB_WIDTH = 320

/** Largest generated WebP thumbnail, bytes. */
export const THUMB_MAX_BYTES = 51_200

/** Stage backdrop: 96 px wide, blurred on the server so Linux needs no filter. */
export const BLUR_WIDTH = 96
export const BLUR_SIGMA = 8
export const BLUR_SATURATION = 1.5

export const PREVIEW_WIDTH = 640
export const PREVIEW_MAX_WIDTH = 1920
export const PREVIEW_AT_SEC = 0.5

/** Poster widths. Requests round up to the next bucket, capped at the last. */
export const POSTER_WIDTHS = [320, 640, 960, 1280, 1600, 1920] as const

/** Bumped when the thumb encoder changes, so old files regenerate. */
export const THUMB_ENCODER_VERSION = 2

/** Thumb cache: 30 days unused, 1 GB cap trimmed to 800 MB. */
export const THUMB_UNUSED_DAYS = 30
export const THUMBS_MAX_BYTES = 1024 ** 3
export const THUMBS_TARGET_BYTES = 800 * 1024 ** 2

/** A cache hit refreshes the file mtime at most once a day. */
export const THUMB_TOUCH_MS = 86_400_000

export const MOCK_QUEUE_MS = fastTiming({ name: 'MOCK_QUEUE', normal: 3000, fast: 300 })

export const MOCK_GENERATE_MS = fastTiming({ name: 'MOCK_GENERATE', normal: 6000, fast: 700 })

export const SEED_MAX = 2147483647

export const UPLOAD_CLEANUP_MS = 3_600_000

/** Raw provider error text kept per failure. */
export const PROVIDER_RAW_MAX_CHARS = 500

export const FETCH_TIMEOUTS = {
  submit: 300_000,
  poll: 30_000,
  content: 600_000,
  meta: 15_000,
} as const

export const FFMPEG_TIMEOUTS = {
  probe: 15_000,
  frame: 30_000,
  compatBase: 30_000,
  compatPerSec: 10_000,
  compatMax: 600_000,
  mock: 60_000,
  videoExtract: 900_000,
  videoEncode: 900_000,
} as const

/**
 * Largest output a video upscale may produce, in pixels.
 * Matches the image cap, a 16384 px square.
 */
export const VIDEO_MAX_PIXELS = 268_435_456

/**
 * A video tool refuses more frames than this, one frame is processed at a time.
 */
export const VIDEO_TOOL_MAX_FRAMES = 7_200

/**
 * Raw matting frames sent to one engine batch.
 */
export const VIDEO_RAW_BATCH_FRAMES = 4

/**
 * Most decoded frames the main process keeps alive for one video tool.
 * The decoder reuses this many buffers and pauses until the consumer pulls.
 */
export const VIDEO_FRAME_WINDOW = 8

/**
 * Grade workers per video. Film looks take a while per frame, and a third worker saves a third
 * of the time. More would take the computer away from everything else.
 */
export const GRADE_VIDEO_WORKERS = 3

/**
 * Most bytes one tool step may hold in memory before it spills to disk.
 * A run uses the lower of this cap and a quarter of its free RAM.
 */
export const TOOL_MEMORY_BUDGET_BYTES = 1024 ** 3

/**
 * Smallest file a tool run may store.
 * A truncated encode lands under this.
 */
export const TOOL_OUTPUT_MIN_BYTES = { video: 1024, image: 16 } as const

/**
 * Child stderr kept for an engine that fails before its ready handshake.
 */
export const ENGINE_START_STDERR_LINES = 20
export const ENGINE_START_STDERR_CHARS = 64 * 1024

/**
 * Extracted bytes allowed for one engine pack archive.
 */
export const ENGINE_PACK_MAX_EXTRACTED_BYTES = 1024 * 1024 * 1024

/**
 * Cached CUDA readiness result age before the probe runs again.
 */
export const ENGINE_PROBE_CACHE_MS = 10_000

/**
 * Longest one engine inference may run before the child counts as hung.
 */
export const INFER_DEADLINE_MS = 5 * 60_000

export const PRICE_DEBOUNCE_MS = 500
export const PRICING_FALLBACK_TTL_MS = 5 * 60_000
export const PRICING_LIVE_TTL_MS = 3_600_000

/**
 * Version of the pricing formula that wrote a stored cost.
 * Version 1 is the line-based engine. Bump when a formula changes so
 * calibration ignores actual charges from older formulas.
 */
export const PRICING_VERSION = 1

/** Model catalog cache lifetime. Settings saves clear it. */
export const MODEL_CATALOG_TTL_MS = 60_000

/** Shortest gap between two automatic custom catalog refreshes. */
export const CUSTOM_CATALOG_MIN_REFRESH_MS = 15_000

/** Provider model lists are paginated. More pages than this means the list is incomplete. */
export const MODEL_LIST_MAX_PAGES = 20

/**
 * Longest wait for one custom image job, then the call fails.
 */
export const CUSTOM_IMAGE_MAX_WAIT_MS = 15 * 60_000

/**
 * Longest wait for one custom video job or video tool run, then the call fails.
 */
export const CUSTOM_VIDEO_MAX_WAIT_MS = 60 * 60_000

/** Combined reference seconds custom presets advertise. */
export const CUSTOM_REF_TOTAL_SEC = 30

/** Longest duration a custom model may advertise, in seconds. */
export const CUSTOM_DURATION_MAX_SEC = 120

/** Most quick-pick duration options kept from one custom model. */
export const CUSTOM_DURATION_OPTIONS_MAX = 64

/** Largest video download accepted from a custom endpoint. */
export const CUSTOM_VIDEO_DOWNLOAD_MAX_BYTES = 512 * 1024 * 1024

/**
 * Largest image a custom tool may return. Above the generation limit,
 * because a lossless 4x upscale is far larger than any generated image.
 */
export const CUSTOM_TOOL_IMAGE_MAX_BYTES = 256 * 1024 * 1024

/** Filter sets the sorted History keeps between writes. Every typed search text is one. */
export const HISTORY_SORT_CACHE_MAX = 16

/** Largest video download accepted from OpenRouter. */
export const OPENROUTER_VIDEO_MAX_BYTES = 2 * 1024 ** 3

/** Fresh availability check timeout on Generate. */
export const CUSTOM_CHECK_TIMEOUT_MS = 3_000

/** Days a missing custom model stays in the cache before it is dropped. */
export const CUSTOM_MISSING_KEEP_DAYS = 30

/** One request to ComfyUI Manager while the node pack installs. */
export const PACK_REQUEST_TIMEOUT_MS = 10_000

/** Pause between two questions about a running install or restart. */
export const PACK_POLL_MS = 1_000

/** How long one click waits for ComfyUI Manager. The install itself goes on after that. */
export const PACK_INSTALL_WAIT_MS = 120_000

/** How long one click waits for ComfyUI to come back after the install. */
export const PACK_RESTART_WAIT_MS = 90_000

/** Largest ComfyUI workflow file that can be converted. The largest known community file is 1.8 MB. */
export const COMFY_WORKFLOW_MAX_BYTES = 20_000_000

/**
 * Nodes, and inputs, outputs and links together, with every placed subgraph counted on its own.
 * The largest of 1,300 real files has 1,100 nodes and 8,600 inputs, outputs and links.
 */
export const COMFY_WORKFLOW_MAX_NODES = 50_000
export const COMFY_WORKFLOW_MAX_WIRING = 100_000

/** Subgraphs inside subgraphs. */
export const COMFY_WORKFLOW_MAX_DEPTH = 32

/** A health state older than this is refreshed on the next use. */
export const ENDPOINT_HEALTH_MAX_AGE_MS = 30_000

/**
 * A reported `max_running` older than this no longer counts, and the endpoint gets one slot.
 * Longer than the health age, because job polls keep the health fresh but never repeat the limit.
 */
export const ENDPOINT_CAPACITY_MAX_AGE_MS = 10 * 60_000

/** Consecutive failures before an idle endpoint is reported offline. */
export const ENDPOINT_FAILURE_THRESHOLD = 2

/** Consecutive failures before an endpoint with a running job is reported offline. */
export const ENDPOINT_JOB_FAILURE_THRESHOLD = 3

/**
 * Cached server tests kept in memory, oldest insertion evicted first.
 */
export const ENDPOINT_TEST_CACHE_LIMIT = 32

export const SUBMIT_GRACE_MS = fastTiming({ name: 'SUBMIT_GRACE', normal: 10_000, fast: 1_000 })

export const SUBMIT_YIELD_MS = 50
export const GRACE_STALE_MS = 60_000

/** A live owner with a lock this young may still be booting. */
export const LOCK_BOOT_GRACE_MS = 60_000

/** Sends outlive the submit timeout, so quitting waits for a request that may be billed. */
export const SHUTDOWN_SEND_WAIT_MS = FETCH_TIMEOUTS.submit + 5_000

/**
 * Image calls share one global limiter, so two records each run their own waves.
 * Quitting waits for both records' waves plus room to save.
 */
export const SHUTDOWN_IMAGE_WAIT_MS =
  SUBMIT_QUEUE_CONCURRENCY *
  Math.ceil(IMAGE_COUNT_MAX / IMAGE_SUBMIT_PARALLEL) *
  (FETCH_TIMEOUTS.submit + 5_000)

/** One download may run until the content timeout, plus room to write the result. */
export const SHUTDOWN_DOWNLOAD_WAIT_MS = FETCH_TIMEOUTS.content + 30_000
export const SHUTDOWN_EXIT_DELAY_MS = 100

/** A save-dialog path may overwrite only this long after the dialog returned it. */
export const EXPORT_TOKEN_TTL_MS = 10 * 60_000

export const REMOTE_LINK_TTL_SEC = 7200
export const REMOTE_UNUSED_DAYS = 30

/** Must stay below the 30 day R2 lifecycle rule in docs/user/CLOUDFLARE-R2.md. */
export const REMOTE_REFRESH_DAYS = 25
export const REMOTE_MOCK_MBPS = 20

/** Cloudflare free R2 storage in GB-month. */
export const REMOTE_FREE_GB = 10

/** Tracked refs/ cap, leaving 2 GB of headroom inside the free tier. */
export const REMOTE_MAX_GB = 8

export const GRID_TILE_ASPECT = '1 / 1'
export const ZOOM_MIN = 0
export const ZOOM_MAX = 5
export const DETAILS_MIN_WIDTH = 240
export const ROW_MIN_HEIGHT = 280

/** Default docked panel width, the video picker size. */
export const DOCKED_PANEL_WIDTH = 560

/** Gap kept between a docked panel and the viewport edges. */
export const DOCKED_PANEL_EDGE_GAP = 16

/**
 * Frames the media width hook retries a zero measurement before it stops.
 */
export const MEDIA_WIDTH_RETRY_FRAMES = 30

/**
 * Glass fallback frame-time p95 above which Full drops to Light.
 */
export const FALLBACK_P95_MS = 25

/**
 * Glass fallback probe window at startup and on focus.
 */
export const FALLBACK_PROBE_MS = 2_000
