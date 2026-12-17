import { clamp, isNil } from 'lodash-es'

import { isRunActive, type ToolStatus } from './tools/tool-types'

const PROGRESS_PHASES = ['running', 'waiting', 'saving'] as const

export type ProgressPhase = (typeof PROGRESS_PHASES)[number]

// Only the running phase has a real percent, so it owns the ring view.
const RING_PHASE: ProgressPhase = PROGRESS_PHASES[0]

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

interface EtaParams {
  done: number
  total: number
  elapsedMs: number
}

/**
 * Seconds left from the frame rate so far.
 * Null until one frame finishes and the total is known.
 */
export function etaSecondsOf(params: EtaParams): number | null {
  const { done, total, elapsedMs } = params

  if (done <= 0 || total <= done || elapsedMs <= 0) {
    return null
  }

  return ((total - done) * (elapsedMs / done)) / 1000
}

/**
 * A ring needs a real percent from a running engine or download. Waiting and saving get one spinner.
 */
export function progressView(entry: ProgressEntry): ProgressView {
  const { phase, progress } = entry

  if (phase !== RING_PHASE || isNil(progress) || !Number.isFinite(progress) || progress <= 0) {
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

  if (entry.isWaiting || !isRunActive(entry.status)) {
    return 'waiting'
  }

  if (entry.status === 'queued' || entry.status === 'waiting') {
    return 'waiting'
  }

  return 'running'
}
