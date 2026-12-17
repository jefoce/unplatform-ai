import { isNil } from 'lodash-es'

import type { EditVersion } from '@/core/schemas/edit-stack'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import { isGenerationActiveStatus } from '@/core/types'
import { formatClock } from '@/lib/format'

/**
 * Creation time shown in the details footer: the viewed version's own time, the
 * first generation's only when no version is viewed. A record moved to the top by
 * a new tool run then shows when that version was made.
 */
export function detailsCreatedAt(createdAt: string, version: EditVersion | null): string {
  if (isNil(version)) {
    return createdAt
  }

  return version.createdAt
}

export type VideoTimeKind = 'media' | 'run'

/** Media duration or labelled live run time shown at the bottom right of details. */
export interface VideoTimeDisplay {
  kind: VideoTimeKind
  text: string
}

export interface VideoTimeDisplayParams {
  record: GenerationRecord
  version: EditVersion | null
  now?: number | null
}

function mediaDurationSec(record: GenerationRecord, version: EditVersion | null): number | null {
  if (!isNil(version)) {
    return version.durationSec ?? null
  }

  if (!isNil(record.output) && !isNil(record.output.durationSec)) {
    return record.output.durationSec
  }

  if (record.status === 'completed') {
    return record.input.duration
  }

  return null
}

/**
 * Length of the viewed version as m:ss, never a wall time across runs of other versions.
 * A live generation shows only its own labelled run clock.
 */
export function videoTimeDisplay(params: VideoTimeDisplayParams): VideoTimeDisplay | null {
  const { record, version, now } = params
  const durationSec = mediaDurationSec(record, version)

  if (!isNil(durationSec)) {
    return { kind: 'media', text: formatClock(durationSec) }
  }

  if (isNil(now) || !isGenerationActiveStatus(record.status)) {
    return null
  }

  const elapsedSec = (now - new Date(record.createdAt).getTime()) / 1000

  return { kind: 'run', text: `Run ${formatClock(elapsedSec)}` }
}
