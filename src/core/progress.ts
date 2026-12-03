import { clamp, isNil } from 'lodash-es'

import { isOneOf } from './guards'
import { TOOL_ACTIVE_STATUSES, type ToolStatus } from './tools/tool-types'

const PROGRESS_PHASES = ['running', 'waiting', 'saving'] as const

export type ProgressPhase = (typeof PROGRESS_PHASES)[number]

export interface ProgressEntry {
  phase: ProgressPhase
  progress: number | null
}

interface RingProgressView {
  kind: 'ring'
  value: number
}

interface SpinnerProgressView {
  kind: 'spinner'
}

export type ProgressView = RingProgressView | SpinnerProgressView

interface RunProgressEntry {
  status: ToolStatus
  isWaiting: boolean
}

/**
 * A ring needs a real percent from a running engine or download. Waiting and saving get one spinner.
 */
export function progressView(entry: ProgressEntry): ProgressView {
  const { phase, progress } = entry

  if (
    !isOneOf(PROGRESS_PHASES, phase) ||
    phase !== 'running' ||
    isNil(progress) ||
    !Number.isFinite(progress) ||
    progress <= 0
  ) {
    return { kind: 'spinner' }
  }

  return { kind: 'ring', value: clamp(progress, 0, 100) }
}

/**
 * Maps a tool run status to the phase its progress row shows.
 */
export function progressPhaseOfRun(entry: RunProgressEntry): ProgressPhase {
  if (entry.status === 'saving') {
    return 'saving'
  }

  if (entry.isWaiting || !isOneOf(TOOL_ACTIVE_STATUSES, entry.status)) {
    return 'waiting'
  }

  if (entry.status === 'queued' || entry.status === 'waiting') {
    return 'waiting'
  }

  return 'running'
}
