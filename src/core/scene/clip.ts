import { z } from 'zod'

import type { PixelSize } from '../media/geometry'

/** What a scene clip shows: light and shape, only distance, or only the people's joints. */
export const SCENE_OUTPUTS = ['grey', 'depth', 'skeleton'] as const

export type SceneOutput = (typeof SCENE_OUTPUTS)[number]

export const OUTPUT_TITLES = {
  grey: 'Picture',
  depth: 'Depth',
  skeleton: 'Skeleton',
} satisfies Record<SceneOutput, string>

export const SCENE_CLIP_FPS = 24

/** A moment of a clip and how long the clip is. `at` is 0 at the first frame and 1 at the last. */
export interface ClipTime {
  at: number
  clipSeconds: number
}

/** Every movement begins the same, however long the clip is. */
export const CLIP_START: ClipTime = { at: 0, clipSeconds: 1 }

/** Any whole second, as for a video. References of video models are at most 15 s together. */
export const MIN_CLIP_SECONDS = 2
export const MAX_CLIP_SECONDS = 15
export const QUICK_SECONDS = [3, 5, 8, 10, 15] as const
export const CLIP_ASPECTS = ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'] as const

export type ClipAspect = (typeof CLIP_ASPECTS)[number]

export const CLIP_SIZES = {
  '16:9': { width: 1280, height: 720 },
  '9:16': { width: 720, height: 1280 },
  '1:1': { width: 960, height: 960 },
  '4:3': { width: 1104, height: 832 },
  '3:4': { width: 832, height: 1104 },
  '21:9': { width: 1472, height: 632 },
} satisfies Record<ClipAspect, PixelSize>

/** A clip moves. A still is one shot, so everything about time is hidden. */
export const SCENE_MODES = ['clip', 'still'] as const

export type SceneMode = (typeof SCENE_MODES)[number]

/** Kind, length and shape of the result. */
export const ClipFormatSchema = z.object({
  seconds: z.number().int().min(MIN_CLIP_SECONDS).max(MAX_CLIP_SECONDS),
  aspect: z.enum(CLIP_ASPECTS),
  mode: z.enum(SCENE_MODES),
})

export type ClipFormat = z.infer<typeof ClipFormatSchema>

export const START_FORMAT: ClipFormat = { seconds: 5, aspect: '16:9', mode: 'clip' }

const MAX_CLIP_FRAMES = 30 * 30
const MAX_CLIP_SIDE = 1920

/** One saved scene. Hundreds of pose keys take a few megabytes. */
export const MAX_SCENE_BODY_BYTES = 16 * 1024 * 1024

/** Largest frame stream one clip may send. */
export const SCENE_CLIP_MAX_BYTES = 512 * 1024 * 1024

/** Largest single JPEG frame. */
export const SCENE_FRAME_MAX_BYTES = 8 * 1024 * 1024

/** Query of a clip upload. The body holds each JPEG frame after its byte length. */
export const SceneClipQuerySchema = z.object({
  title: z.string().trim().min(1).max(60),
  fps: z.coerce.number().int().min(1).max(60),
  frames: z.coerce.number().int().min(1).max(MAX_CLIP_FRAMES),
  width: z.coerce.number().int().min(64).max(MAX_CLIP_SIDE).multipleOf(2),
  height: z.coerce.number().int().min(64).max(MAX_CLIP_SIDE).multipleOf(2),

  /** One WAV file as long as the clip follows the last frame. */
  sound: z.stringbool().default(false),
})

export type SceneClipQuery = z.infer<typeof SceneClipQuerySchema>

export function clipFrames(format: ClipFormat): number {
  return format.seconds * SCENE_CLIP_FPS
}
