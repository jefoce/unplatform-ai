import 'server-only'

import { isNil } from 'lodash-es'

import type { UploadsById } from '@/core/api/uploads'
import type { VideoPreset } from '@/core/presets/video/types'
import type { GenerationInput } from '@/core/schemas/generation-record'

interface SendInlineParams {
  uploads: UploadsById
  preset: VideoPreset
  input: GenerationInput
}

/**
 * True when a refused link may be tried again inside the request.
 * Most Edit models take the clip only as a link, so a second try would fail the same way.
 */
export function canSendInline(params: SendInlineParams): boolean {
  const { uploads, preset, input } = params

  if (input.tab !== 'edit' || isNil(input.editSource)) {
    return true
  }

  const size = uploads[input.editSource]?.sizeBytes ?? 0
  const limit = preset.edit?.inlineMaxBytes ?? 0

  return size <= limit
}
