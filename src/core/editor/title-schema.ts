import { z } from 'zod'

import { EDITOR_CLIP_CUES_MAX } from './limits'
import { ColorSchema, PercentSchema } from './value-schemas'

/**
 * Kinds of letters, not font files. Every computer has its own font for each kind,
 * and the webview draws the letters for the export too, so both always match.
 */
export const TITLE_FONTS = ['sans', 'round', 'heavy', 'narrow', 'serif', 'hand', 'mono'] as const

export type TitleFont = (typeof TITLE_FONTS)[number]

export const TITLE_ALIGNS = ['left', 'center', 'right'] as const

export type TitleAlign = (typeof TITLE_ALIGNS)[number]

/** How a title comes in or goes out. */
export const TITLE_MOVES = [
  'none',
  'fade',
  'rise',
  'drop',
  'slide',
  'pop',
  'zoom',
  'blur',
  'type',
  'words',
  'wave',
  'spin',
] as const

export type TitleMove = (typeof TITLE_MOVES)[number]

/** Movement that repeats while a title stands. */
export const TITLE_LOOPS = [
  'none',
  'pulse',
  'float',
  'wave',
  'shake',
  'swing',
  'flicker',
  'glitch',
] as const

export type TitleLoop = (typeof TITLE_LOOPS)[number]

/** What the spoken word of a caption looks like. */
export const WORD_STYLES = ['none', 'color', 'plate', 'pop', 'reveal'] as const

export type WordStyle = (typeof WORD_STYLES)[number]

export const CUE_WORDS_MAX = 40

/** Values with a slider. Each one can have points. */
export const TITLE_NUMBERS = [
  'spacing',
  'outline',
  'shadow',
  'shadowBlur',
  'shadowDistance',
  'shadowAngle',
  'glow',
  'plate',
  'plateRound',
  'blur',
  'split',
] as const

export type TitleNumber = (typeof TITLE_NUMBERS)[number]

/** Frames count from the clip start. They may lie outside after a trim. */
const CueWordSchema = z.object({
  text: z.string().max(80),
  frame: z.number().int().min(-1_000_000).max(1_000_000),
})

/** One caption: a few words that show together. */
const TitleCueSchema = z.object({
  frame: z.number().int().min(-1_000_000).max(1_000_000),
  endFrame: z.number().int().min(-1_000_000).max(1_000_000),
  words: z.array(CueWordSchema).min(1).max(CUE_WORDS_MAX),
})

export type TitleCue = z.infer<typeof TitleCueSchema>

export const ClipTitleSchema = z.object({
  text: z.string().max(300),
  color: ColorSchema,
  isBold: z.boolean().default(true),
  isItalic: z.boolean().default(false),
  isUpper: z.boolean().default(false),
  font: z.enum(TITLE_FONTS).default('sans'),
  align: z.enum(TITLE_ALIGNS).default('center'),

  /** Line height in percent of the letter size. */
  leading: z.number().min(80).max(200).default(118),

  /** Second color of the letters, from top to bottom. */
  endColor: ColorSchema.nullable().default(null),
  outlineColor: ColorSchema.default('#000000'),
  shadowColor: ColorSchema.default('#000000'),
  glowColor: ColorSchema.default('#a6ff4d'),
  plateColor: ColorSchema.default('#000000'),
  spacing: z.number().min(-10).max(100).default(0),
  outline: PercentSchema.default(0),
  shadow: PercentSchema.default(55),
  shadowBlur: PercentSchema.default(24),
  shadowDistance: PercentSchema.default(8),
  shadowAngle: z.number().min(-180).max(180).default(90),
  glow: PercentSchema.default(0),
  plate: PercentSchema.default(0),
  plateRound: PercentSchema.default(30),
  blur: PercentSchema.default(0),
  split: PercentSchema.default(0),
  moveIn: z.enum(TITLE_MOVES).default('none'),
  moveOut: z.enum(TITLE_MOVES).default('none'),
  loop: z.enum(TITLE_LOOPS).default('none'),
  inSec: z.number().min(0.1).max(3).default(0.6),
  outSec: z.number().min(0.1).max(3).default(0.5),

  /** Captions. With them `text` is not shown. */
  cues: z.array(TitleCueSchema).max(EDITOR_CLIP_CUES_MAX).default([]),
  wordStyle: z.enum(WORD_STYLES).default('none'),
  wordColor: ColorSchema.default('#ffe14d'),
})

export type ClipTitle = z.infer<typeof ClipTitleSchema>

export const NEW_TITLE: ClipTitle = ClipTitleSchema.parse({ text: 'Your title', color: '#ffffff' })
