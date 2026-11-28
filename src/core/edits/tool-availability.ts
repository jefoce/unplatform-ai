import { isNil } from 'lodash-es'

import type { EditStack, EditVersion } from '../schemas/edit-stack'
import type { UpscaleScale } from '../tools/tiling/tile-plan'
import { isToolKindForMedia } from '../tools/tool-catalog'
import type { ToolKind } from '../tools/tool-kind'

const UPSCALE_SCALES: readonly UpscaleScale[] = [2, 4]

/**
 * JPEG maximum side in libvips, the smallest of the result encoders.
 */
const ENCODER_MAX_SIDE_PX = 65_535

export const TOOL_ENCODER_LIMIT_REASON = `Too large for the encoder (max ${String(ENCODER_MAX_SIDE_PX)} px side)`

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
  const id = versionId ?? stack.coverId

  return (
    stack.versions.find((version) => {
      return version.id === id
    }) ?? null
  )
}

function upscaleTargets(side: number): UpscaleScale[] {
  return UPSCALE_SCALES.filter((scale) => {
    return side * scale <= ENCODER_MAX_SIDE_PX
  })
}

interface AvailabilityContext {
  media: 'image' | 'video'
  side: number
}

function versionSide(version: EditVersion | null): number {
  if (isNil(version)) {
    return 0
  }

  return Math.max(version.width, version.height)
}

function mediaFor(isVideo: boolean): 'image' | 'video' {
  if (isVideo) {
    return 'video'
  }

  return 'image'
}

function stateFor(kind: ToolKind, context: AvailabilityContext): ToolAvailabilityState {
  const { media, side } = context

  if (!isToolKindForMedia(kind, media)) {
    return { enabled: false, reason: UNSUPPORTED_REASON[media] }
  }

  if (kind !== 'upscale') {
    return { enabled: true, reason: null }
  }

  const scales = upscaleTargets(side)

  if (scales.length === 0) {
    return { enabled: false, reason: TOOL_ENCODER_LIMIT_REASON, scales }
  }

  return { enabled: true, reason: null, scales }
}

/**
 * Tool state for one edit version.
 * Only the encoder side limit disables a tool, a repeated tool stays available.
 */
export function toolAvailability(params: ToolAvailabilityParams): ToolAvailability {
  const { isVideo } = params
  const version = selectedVersion(params)
  const media = mediaFor(isVideo)
  const side = versionSide(version)
  const context: AvailabilityContext = { media, side }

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
