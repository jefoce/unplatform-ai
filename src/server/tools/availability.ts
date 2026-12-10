import 'server-only'

import { isNil } from 'lodash-es'

import {
  selectedToolVersion,
  TOOL_PIXEL_LIMIT_REASON,
  toolAvailability,
  upscaleTargetState,
} from '@/core/edits/tool-availability'
import { FFMPEG_VIDEO_TOOLS_REASON } from '@/core/media/ffmpeg-features'
import type { EditVersion } from '@/core/schemas/edit-stack'
import type { UpscaleScale } from '@/core/tools/tiling/tile-plan'
import type { ToolKind } from '@/core/tools/tool-kind'

import { HttpError } from '../errors'
import { readFfmpegCapabilities } from '../media/ffmpeg-capabilities'
import { readEditStack } from '../repos/edit-stacks'

interface AssertToolAvailableParams {
  kind: ToolKind
  recordId: string | null
  versionId: string | null
  isVideo: boolean
  scale: UpscaleScale | null
}

interface UpscaleFitParams {
  kind: ToolKind
  scale: UpscaleScale | null
  isVideo: boolean
  version: EditVersion | null
}

function assertUpscaleFits(params: UpscaleFitParams): void {
  const { kind, scale, isVideo, version } = params

  if (kind !== 'upscale' || isNil(scale) || isNil(version)) {
    return
  }

  const media = isVideo ? 'video' : 'image'

  const target = upscaleTargetState({
    size: { width: version.width, height: version.height },
    scale,
    media,
  })

  if (!target.enabled && !isNil(target.reason)) {
    const isPixelCap = target.reason === TOOL_PIXEL_LIMIT_REASON
    const status = isPixelCap ? 400 : 409

    throw new HttpError(status, target.reason)
  }
}

/**
 * Rejects video work when the live ffmpeg misses a component.
 * Runs on every start so a replaced binary is seen.
 */
export async function assertVideoToolReady(): Promise<void> {
  const capabilities = await readFfmpegCapabilities()

  if (capabilities.isReady) {
    return
  }

  throw new HttpError(409, capabilities.reason ?? FFMPEG_VIDEO_TOOLS_REASON)
}

/**
 * Rejects a tool run the selected version forbids.
 * Records without a stack yet allow every tool.
 */
export async function assertToolAvailable(params: AssertToolAvailableParams): Promise<void> {
  const { kind, recordId, versionId, isVideo, scale } = params

  if (isVideo) {
    await assertVideoToolReady()
  }

  if (isNil(recordId)) {
    return
  }

  const stack = await readEditStack(recordId)

  if (isNil(stack)) {
    return
  }

  const version = selectedToolVersion(stack, versionId)

  assertUpscaleFits({ kind, scale, isVideo, version })

  const entry = toolAvailability({ stack, versionId, isVideo })[kind]

  if (entry.enabled) {
    return
  }

  throw new HttpError(409, entry.reason ?? 'This tool is not available')
}
