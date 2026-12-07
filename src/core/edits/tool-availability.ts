import { isNil } from 'lodash-es'

import { CLEAN_UP_MAX_SIZE, MAX_IMAGE_PIXELS, VIDEO_MAX_PIXELS } from '../constants'
import type { PixelSize } from '../media/geometry'
import type { EditStack, EditVersion } from '../schemas/edit-stack'
import type { UpscaleScale } from '../tools/tiling/tile-plan'
import { isToolKindForMedia } from '../tools/tool-catalog'
import type { ToolKind } from '../tools/tool-kind'

export const UPSCALE_SCALES: readonly UpscaleScale[] = [2, 4]

/**
 * JPEG maximum side in libvips, the smallest of the result encoders.
 */
const ENCODER_MAX_SIDE_PX = 65_535

export const TOOL_ENCODER_LIMIT_REASON = `Too large for the encoder (max ${String(ENCODER_MAX_SIDE_PX)} px side)`

export const TOOL_PIXEL_LIMIT_REASON = 'Result would be too large'

/**
 * Message a menu or panel shows when a source is over the Clean up limit.
 */
export function cleanUpSizeLimitMessage(): string {
  const { width, height } = CLEAN_UP_MAX_SIZE

  return `Clean up works up to ${width}×${height}. Use a smaller version.`
}

export function isCleanUpSizeAllowed(size: PixelSize): boolean {
  return size.width * size.height <= CLEAN_UP_MAX_SIZE.width * CLEAN_UP_MAX_SIZE.height
}

export interface UpscaleTargetState {
  scale: UpscaleScale
  enabled: boolean
  reason: string | null
}

interface UpscaleTargetParams {
  size: PixelSize
  scale: UpscaleScale
  media: 'image' | 'video'
}

export interface UpscaleTargetsParams {
  size: PixelSize | null
  scales: readonly UpscaleScale[]
  media: 'image' | 'video'
}

export interface ToolAvailabilityState {
  enabled: boolean
  reason: string | null
  scales?: readonly UpscaleScale[]
}

export type ToolAvailability = Record<ToolKind, ToolAvailabilityState>

interface ToolAvailabilityParams {
  stack: EditStack
  versionId: string | null
  isVideo: boolean
}

const UNSUPPORTED_REASON = {
  image: 'Not available for images',
  video: 'Not available for videos',
} satisfies Record<'image' | 'video', string>

function selectedVersion(params: ToolAvailabilityParams): EditVersion | null {
  const { stack, versionId } = params

  return selectedToolVersion(stack, versionId)
}

/**
 * The version a tool runs from, the cover when no version is picked.
 */
export function selectedToolVersion(
  stack: EditStack,
  versionId: string | null,
): EditVersion | null {
  const id = versionId ?? stack.coverId

  return (
    stack.versions.find((version) => {
      return version.id === id
    }) ?? null
  )
}

function pixelCapFor(media: 'image' | 'video'): number {
  if (media === 'video') {
    return VIDEO_MAX_PIXELS
  }

  return MAX_IMAGE_PIXELS
}

/**
 * State for one upscale target. The pixel cap is checked before the side
 * limit so a result over the cap reports the size reason.
 */
export function upscaleTargetState(params: UpscaleTargetParams): UpscaleTargetState {
  const { size, scale, media } = params
  const outputPixels = size.width * size.height * scale * scale
  const outputSide = Math.max(size.width, size.height) * scale

  if (outputPixels > pixelCapFor(media)) {
    return { scale, enabled: false, reason: TOOL_PIXEL_LIMIT_REASON }
  }

  if (outputSide > ENCODER_MAX_SIDE_PX) {
    return { scale, enabled: false, reason: TOOL_ENCODER_LIMIT_REASON }
  }

  return { scale, enabled: true, reason: null }
}

/**
 * State for each requested scale, enabled while the source is unknown.
 */
export function upscaleTargetsFor(params: UpscaleTargetsParams): UpscaleTargetState[] {
  const { size, scales, media } = params

  if (isNil(size)) {
    return scales.map((scale) => {
      return { scale, enabled: true, reason: null }
    })
  }

  return scales.map((scale) => {
    return upscaleTargetState({ size, scale, media })
  })
}

function upscaleTargetStates(params: Omit<UpscaleTargetParams, 'scale'>): UpscaleTargetState[] {
  return upscaleTargetsFor({ ...params, scales: UPSCALE_SCALES })
}

interface AvailabilityContext {
  media: 'image' | 'video'
  size: PixelSize
}

function versionSize(version: EditVersion | null): PixelSize {
  if (isNil(version)) {
    return { width: 0, height: 0 }
  }

  return { width: version.width, height: version.height }
}

function mediaFor(isVideo: boolean): 'image' | 'video' {
  if (isVideo) {
    return 'video'
  }

  return 'image'
}

function stateFor(kind: ToolKind, context: AvailabilityContext): ToolAvailabilityState {
  const { media, size } = context

  if (!isToolKindForMedia(kind, media)) {
    return { enabled: false, reason: UNSUPPORTED_REASON[media] }
  }

  if (kind === 'clean_up' && !isCleanUpSizeAllowed(size)) {
    return { enabled: false, reason: cleanUpSizeLimitMessage() }
  }

  if (kind !== 'upscale') {
    return { enabled: true, reason: null }
  }

  const targets = upscaleTargetStates({ size, media })

  const scales = targets
    .filter((target) => {
      return target.enabled
    })
    .map((target) => {
      return target.scale
    })

  if (scales.length === 0) {
    const [first] = targets

    return { enabled: false, reason: first?.reason ?? TOOL_ENCODER_LIMIT_REASON, scales }
  }

  return { enabled: true, reason: null, scales }
}

/**
 * Tool state for one edit version.
 * The output pixel and encoder side limits disable a scale, a repeated tool stays available.
 */
export function toolAvailability(params: ToolAvailabilityParams): ToolAvailability {
  const { isVideo } = params
  const version = selectedVersion(params)
  const media = mediaFor(isVideo)
  const size = versionSize(version)
  const context: AvailabilityContext = { media, size }

  return {
    upscale: stateFor('upscale', context),
    remove_background: stateFor('remove_background', context),
    clean_up: stateFor('clean_up', context),
    restore: stateFor('restore', context),
    blur_background: stateFor('blur_background', context),
    smooth_motion: stateFor('smooth_motion', context),
    mask: stateFor('mask', context),
  }
}
