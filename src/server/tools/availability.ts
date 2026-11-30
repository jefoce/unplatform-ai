import 'server-only'

import { isNil } from 'lodash-es'

import { toolAvailability } from '@/core/edits/tool-availability'
import { FFMPEG_VIDEO_TOOLS_REASON } from '@/core/media/ffmpeg-features'
import type { ToolKind } from '@/core/tools/tool-kind'

import { HttpError } from '../errors'
import { readFfmpegCapabilities } from '../media/ffmpeg-capabilities'
import { readEditStack } from '../repos/edit-stacks'

interface AssertToolAvailableParams {
  kind: ToolKind
  recordId: string | null
  versionId: string | null
  isVideo: boolean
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
  const { kind, recordId, versionId, isVideo } = params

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

  const entry = toolAvailability({ stack, versionId, isVideo })[kind]

  if (entry.enabled) {
    return
  }

  throw new HttpError(409, entry.reason ?? 'This tool is not available')
}
