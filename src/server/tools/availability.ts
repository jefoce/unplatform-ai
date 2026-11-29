import 'server-only'

import { isNil } from 'lodash-es'

import { toolAvailability } from '@/core/edits/tool-availability'
import { FFMPEG_VIDEO_TOOLS_REASON } from '@/core/media/ffmpeg-features'
import type { ToolKind } from '@/core/tools/tool-kind'

import { HttpError } from '../errors'
import { ffmpegCapabilities } from '../media/ffmpeg-capabilities'
import { readEditStack } from '../repos/edit-stacks'

interface AssertToolAvailableParams {
  kind: ToolKind
  recordId: string
  versionId: string | null
  isVideo: boolean
}

/**
 * Rejects a tool run the selected version forbids.
 * Records without a stack yet allow every tool.
 */
export async function assertToolAvailable(params: AssertToolAvailableParams): Promise<void> {
  const { kind, recordId, versionId, isVideo } = params

  if (isVideo) {
    const capabilities = await ffmpegCapabilities()

    if (!capabilities.isReady) {
      throw new HttpError(409, capabilities.reason ?? FFMPEG_VIDEO_TOOLS_REASON)
    }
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
