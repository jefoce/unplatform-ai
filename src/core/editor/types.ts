import { isString } from 'lodash-es'
import { z } from 'zod'

import { GradeSchema } from '../grade/grade'
import { isRecord } from '../guards'
import { ClipMaskSchema } from './clip-mask'
import { EFFECT_IDS } from './effects'
import { EDITOR_CLIPS_MAX, EDITOR_TRACKS_MAX } from './limits'
import { LOOK_IDS } from './looks'
import { isSettingId, SETTING_IDS } from './setting-ids'
import { ClipTitleSchema } from './title-schema'
import { TRANSITION_IDS } from './transitions'
import { ColorSchema, PercentSchema } from './value-schemas'

const EditorTrackKindSchema = z.enum(['video', 'audio'])

export type EditorTrackKind = z.infer<typeof EditorTrackKindSchema>

const EditorClipKindSchema = z.enum(['video', 'image', 'audio', 'title'])

export type EditorClipKind = z.infer<typeof EditorClipKindSchema>

/** Fit shows the whole picture and leaves the rest open. Fill covers the box and crops. */
export const CLIP_FITS = ['fit', 'fill'] as const

export type ClipFit = (typeof CLIP_FITS)[number]

export const MAX_GAIN = 2
export const MAX_VOLUME_POINTS = 64
export const MIN_SPEED = 0.25
export const MAX_SPEED = 4

const EditorSizeSchema = z.object({
  width: z.number().int().min(16).max(4096),
  height: z.number().int().min(16).max(4096),
})

/** Files may be much larger than a canvas: camera photos, upscaled pictures. */
const SourceSizeSchema = z.object({
  width: z.number().int().min(1).max(65_535),
  height: z.number().int().min(1).max(65_535),
})

const GainSchema = z.number().min(0).max(MAX_GAIN)
const AdjustSchema = z.number().min(-100).max(100).default(0)

const EditorTrackSchema = z.object({
  id: z.string().min(1),
  kind: EditorTrackKindSchema,
  isMuted: z.boolean().default(false),
  isSolo: z.boolean().default(false),
  volume: GainSchema.default(1),
})

export type EditorTrack = z.infer<typeof EditorTrackSchema>

/**
 * Place of a clip on the canvas, in fractions of the project size.
 * A box may leave the canvas, so a picture can be moved partly out of view.
 */
const ClipBoxSchema = z.object({
  x: z.number().min(-4).max(4),
  y: z.number().min(-4).max(4),
  width: z.number().gt(0).max(4),
  height: z.number().gt(0).max(4),
})

export type ClipBox = z.infer<typeof ClipBoxSchema>

/** One point of the volume line. The frame counts from the clip start. */
const VolumePointSchema = z.object({
  frame: z.number().int().min(0),
  gain: GainSchema,
})

export type VolumePoint = z.infer<typeof VolumePointSchema>

export const MOTION_POINTS_MAX = 24
export const MOTION_ZOOM_MIN = 0.1
export const MOTION_ZOOM_MAX = 4

/**
 * Pose of a clip at one of its frames, on top of its box. The picture glides from point to point.
 * Points may lie outside the clip, so a trim or a split never changes the movement.
 */
const MotionPointSchema = z.object({
  frame: z.number().int().min(-1_000_000).max(1_000_000),
  // Shares of the canvas.
  x: z.number().min(-4).max(4),
  y: z.number().min(-4).max(4),
  zoom: z.number().min(MOTION_ZOOM_MIN).max(MOTION_ZOOM_MAX),
  // Degrees, clockwise.
  turn: z.number().min(-720).max(720),
})

export type MotionPoint = z.infer<typeof MotionPointSchema>

export const SETTING_POINTS_MAX = 64

const ValuePointSchema = z.object({
  frame: z.number().int().min(-1_000_000).max(1_000_000),
  value: z.number().min(-1000).max(1000),
})

/** Points of one setting. The setting glides from point to point. */
const SettingLineSchema = z.object({
  setting: z.string().refine(isSettingId, 'Unknown setting'),
  points: z.array(ValuePointSchema).min(1).max(SETTING_POINTS_MAX),
})

export type SettingLine = z.infer<typeof SettingLineSchema>

/** Points of a setting this version does not have must not stop a project from opening. */
function knownLines(value: unknown): unknown {
  if (!Array.isArray(value)) {
    return value
  }

  return value.filter((line: unknown) => {
    return !isRecord(line) || !isString(line.setting) || isSettingId(line.setting)
  })
}

export const MAX_BEATS = 4000

const ClipEffectSchema = z.object({
  id: z.enum(EFFECT_IDS),
  amount: PercentSchema,
})

const ClipAdjustSchema = z.object({
  brightness: AdjustSchema,
  contrast: AdjustSchema,
  saturation: AdjustSchema,
  warmth: AdjustSchema,
})

export type ClipAdjust = z.infer<typeof ClipAdjustSchema>

export const NO_ADJUST: ClipAdjust = { brightness: 0, contrast: 0, saturation: 0, warmth: 0 }

/** Share of the longest exposure a new clip gets. */
export const NEW_MOTION_BLUR = 50

const DEFAULT_BACKGROUND = '#000000'

export const BACKGROUND_KINDS = ['color', 'blur'] as const

export type BackgroundKind = (typeof BACKGROUND_KINDS)[number]

export const NEW_BACKGROUND = { blur: 50, light: 70 }

export const FULL_BOX: ClipBox = { x: 0, y: 0, width: 1, height: 1 }

/**
 * Timeline positions are whole project frames, so cuts never land between frames.
 * `sourceInSec` stays in seconds, because sources have their own frame rate.
 * Two clips of one track overlap only while a transition runs between them.
 */
const EditorClipSchema = z.object({
  id: z.string().min(1),
  trackId: z.string().min(1),
  label: z.string().max(300).default(''),
  // Titles have no source.
  sourceRef: z.string().default(''),
  kind: EditorClipKindSchema,
  startFrame: z.number().int().min(0),
  durationFrames: z.number().int().min(1),
  sourceInSec: z.number().min(0),
  sourceDurationSec: z.number().min(0).nullable().default(null),
  sourceSize: SourceSizeSchema.nullable().default(null),
  hasAudio: z.boolean().default(false),
  speed: z.number().min(MIN_SPEED).max(MAX_SPEED).default(1),
  volume: GainSchema.default(1),
  volumePoints: z.array(VolumePointSchema).max(MAX_VOLUME_POINTS).default([]),
  fadeInFrames: z.number().int().min(0).default(0),
  fadeOutFrames: z.number().int().min(0).default(0),
  transition: z.enum(TRANSITION_IDS).default('dissolve'),
  box: ClipBoxSchema.default(FULL_BOX),
  fit: z.enum(CLIP_FITS).catch('fit'),
  opacity: PercentSchema.default(100),
  motion: z.array(MotionPointSchema).max(MOTION_POINTS_MAX).default([]),

  /** One movement point is a pose for the whole clip, unless the movement has been started. */
  isMoving: z.boolean().default(false),

  /** Streaks while the clip moves, from its own movement and from transitions. */
  motionBlur: PercentSchema.default(NEW_MOTION_BLUR),
  lines: z.preprocess(knownLines, z.array(SettingLineSchema).max(SETTING_IDS.length)).default([]),

  /** Found beats in source seconds. Clip edges snap to them. */
  beats: z.array(z.number().min(0)).max(MAX_BEATS).default([]),

  /** Shape that cuts the picture. Null shows all of it. */
  mask: ClipMaskSchema.nullable().default(null),

  /** The same settings as the Grade tool. Null while nothing is graded. */
  grade: GradeSchema.nullable().default(null),

  /**
   * Graded version the settings were copied from. Null once the person changed them, so
   * another version never replaces their work.
   */
  gradeVersionId: z.string().nullable().default(null),
  look: z.enum(LOOK_IDS).default('none'),
  lookAmount: PercentSchema.default(100),
  adjust: ClipAdjustSchema.default(NO_ADJUST),
  effects: z.array(ClipEffectSchema).max(EFFECT_IDS.length).default([]),
  title: ClipTitleSchema.nullable().default(null),
})

export type EditorClip = z.infer<typeof EditorClipSchema>

/** Picture settings of a clip that shows its source as it is. Sound clips carry these. */
export const REST_PICTURE = {
  transition: 'dissolve',
  box: FULL_BOX,
  fit: 'fit',
  opacity: 100,
  motion: [],
  isMoving: false,
  motionBlur: NEW_MOTION_BLUR,
  lines: [],
  mask: null,
  grade: null,
  gradeVersionId: null,
  look: 'none',
  lookAmount: 100,
  adjust: NO_ADJUST,
  effects: [],
  title: null,
} satisfies Partial<EditorClip>

/**
 * One project stored in `editor/<uuid>.json`. Tracks go from bottom to top.
 */
export const EditorProjectSchema = z.object({
  id: z.uuid(),
  name: z.string().min(1).max(200),
  size: EditorSizeSchema,

  /** Color behind every clip. */
  background: ColorSchema.default(DEFAULT_BACKGROUND),

  /** `blur` shows a soft copy of the content over the whole canvas, on top of the color. */
  backgroundKind: z.enum(BACKGROUND_KINDS).default('color'),
  backgroundBlur: PercentSchema.default(NEW_BACKGROUND.blur),
  backgroundLight: PercentSchema.default(NEW_BACKGROUND.light),
  fps: z.number().int().min(1).max(60),
  masterVolume: GainSchema.default(1),
  tracks: z.array(EditorTrackSchema).max(EDITOR_TRACKS_MAX * 2),
  clips: z.array(EditorClipSchema).max(EDITOR_CLIPS_MAX),
})

export type EditorProject = z.infer<typeof EditorProjectSchema>
