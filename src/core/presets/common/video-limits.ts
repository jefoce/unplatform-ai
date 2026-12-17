import type { PresetReferences } from '../video/types'
import type { PresetReferenceLimits } from './reference-limits'

/**
 * Wan reference counts. New video families reuse them until a live catalog says otherwise.
 */
export const VIDEO_REFERENCES = {
  image: 10,
  video: 5,
  audio: 5,
  videoTotalSec: 15,
  audioTotalSec: 15,
  videoMinSec: 1,
  videoMaxSec: 15,
  audioMinSec: 1,
  audioMaxSec: 15,
} as const satisfies PresetReferences

/**
 * Reference limits the Wan family proved with a real request. New video families
 * reuse them until a live catalog gives their own numbers.
 */
export const VIDEO_REFERENCE_LIMITS = {
  image: {
    formats: ['jpg', 'jpeg', 'png', 'webp'],
    minSidePx: 240,
    maxSidePx: 8000,
    maxAspect: 8,
    maxBytes: 20 * 1024 * 1024,
    alpha: false,
  },
  video: {
    formats: ['mp4', 'mov'],
    minSidePx: 240,
    maxSidePx: 8000,
    maxAspect: 8,
    maxBytes: 100 * 1024 * 1024,
  },
  audio: { formats: ['wav', 'mp3'], maxBytes: 15 * 1024 * 1024 },
} as const satisfies PresetReferenceLimits
