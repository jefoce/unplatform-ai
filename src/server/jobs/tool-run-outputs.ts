import 'server-only'

import { isOneOf } from '@/core/guards'
import { MEDIA_KINDS, type MediaKind } from '@/core/media/media-types'
import type { UpaiJob } from '@/core/protocol/upai'
import type { ToolOutput } from '@/core/schemas/tool-record'
import type { ToolRole } from '@/core/tools/tool-types'

function kindOf(job: UpaiJob): MediaKind {
  if (isOneOf(MEDIA_KINDS, job.kind)) {
    return job.kind
  }

  return 'image'
}

/**
 * Tool outputs from one finished remote job.
 */
export function outputsOf(job: UpaiJob, role: ToolRole): ToolOutput[] {
  const kind = kindOf(job)

  return (job.urls ?? []).map((file, index) => {
    const isExtraMattingOutput = role === 'remove_background' && index > 0
    const outputRole = isExtraMattingOutput ? 'mask' : 'primary'

    const fps = job.outputs?.[index]?.fps

    return { index, kind, file, role: outputRole, fps }
  })
}
