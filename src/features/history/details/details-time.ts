import { isNil } from 'lodash-es'

import { EDIT_VERSION_TOOL_ID } from '@/core/edits/edit-stack-types'
import type { EditVersion } from '@/core/schemas/edit-stack'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import type { ToolRecord } from '@/core/schemas/tool-record'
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

/** Version id the server gives the first output of a record. */
const ORIGINAL_TOOL_ID = 'original'

export type VideoTimeKind = 'done' | 'run'

/** Time the viewed version took to make, or the live run clock, at the bottom right of details. */
export interface VideoTimeDisplay {
  kind: VideoTimeKind
  text: string
}

/** Tool run timestamps that give its run time. */
export type ToolRunTimes = Pick<ToolRecord, 'status' | 'createdAt' | 'startedAt' | 'updatedAt'>

interface GenerationRunSource {
  kind: 'generation'
}

interface ToolRunSource {
  kind: 'tool'
  toolId: string
}

interface SavedToolRunSource {
  kind: 'saved-tool'
  recordId: string
}

interface NoRunSource {
  kind: 'none'
}

/**
 * Where the viewed version's run time comes from: the record's own generation job,
 * the tool run that added the version, or the tool run that saved a new record.
 */
export type VersionRunSource =
  GenerationRunSource | ToolRunSource | SavedToolRunSource | NoRunSource

export function versionRunSource(
  record: GenerationRecord,
  version: EditVersion | null,
): VersionRunSource {
  // The panel hands over the record of the edit itself, so its own job has the time.
  if (version?.toolId === EDIT_VERSION_TOOL_ID) {
    return { kind: 'generation' }
  }

  if (!isNil(version) && version.toolId !== ORIGINAL_TOOL_ID) {
    return { kind: 'tool', toolId: version.toolId }
  }

  if (!isNil(record.job)) {
    return { kind: 'generation' }
  }

  if (!isNil(record.tool)) {
    return { kind: 'saved-tool', recordId: record.id }
  }

  return { kind: 'none' }
}

function secondsBetween(startIso: string, endIso: string): number | null {
  const seconds = (Date.parse(endIso) - Date.parse(startIso)) / 1000

  if (!Number.isFinite(seconds) || seconds < 0) {
    return null
  }

  return seconds
}

/**
 * Submit to completion of the generation job. Never updatedAt: later tool runs and
 * favorites move it hours past the generation.
 */
export function generationRunSeconds(record: GenerationRecord): number | null {
  const completedAt = record.job?.completedAt

  if (isNil(completedAt)) {
    return null
  }

  return secondsBetween(record.createdAt, completedAt)
}

/** Start to finish of a completed tool run, null while it runs or after it failed. */
export function toolRunSeconds(run: ToolRunTimes | null): number | null {
  if (isNil(run) || run.status !== 'completed') {
    return null
  }

  return secondsBetween(run.startedAt ?? run.createdAt, run.updatedAt)
}

export interface VideoTimeDisplayParams {
  record: GenerationRecord
  version: EditVersion | null
  now?: number | null

  /** Tool run behind the viewed version, when versionRunSource names one. */
  run?: ToolRunTimes | null
}

function viewedRunSeconds(params: VideoTimeDisplayParams): number | null {
  const { record, version, run = null } = params
  const source = versionRunSource(record, version)

  if (source.kind === 'generation') {
    return generationRunSeconds(record)
  }

  if (source.kind === 'none') {
    return null
  }

  return toolRunSeconds(run)
}

/**
 * How long the viewed version took: the generation for the original, the tool run
 * for a tool version. A live generation shows its own labelled run clock.
 */
export function videoTimeDisplay(params: VideoTimeDisplayParams): VideoTimeDisplay | null {
  const { record, now } = params

  if (!isNil(now) && isGenerationActiveStatus(record.status)) {
    const elapsedSec = (now - new Date(record.createdAt).getTime()) / 1000

    return { kind: 'run', text: `Run ${formatClock(elapsedSec)}` }
  }

  const seconds = viewedRunSeconds(params)

  if (isNil(seconds)) {
    return null
  }

  return { kind: 'done', text: formatClock(seconds) }
}
