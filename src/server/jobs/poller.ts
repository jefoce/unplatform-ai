import 'server-only'

import { filter, reject } from 'lodash-es'

import { POLL_INTERVAL_MS, POLL_PARALLEL } from '@/core/constants'
import { isNonEmptyString } from '@/core/guards'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import { isLocalPreset } from '@/core/submit-state'
import { isGenerationActiveStatus } from '@/core/types'

import { cleanupStale } from '../fs/stale-cleanup'
import { globalState } from '../global-state'
import { sweepCompatFiles } from '../media/compat'
import { assertFfmpeg } from '../media/ffmpeg'
import { sweepThumbs } from '../media/thumbs'
import { ensureDirs } from '../paths'
import { sweepRemote } from '../remote/remote-inputs'
import { getGeneration, listActiveGenerations, updateGeneration } from '../repos/generations'
import { secretsReady } from '../secrets'
import { isDownloadQueued, stopDownloads } from './download-queue'
import { processRecord } from './poll-record'
import { interruptText, needsInterruptFail, reconcile } from './reconcile'

/** A run on this Mac answers in a millisecond, and its steps take only seconds. */
const LOCAL_POLL_INTERVAL_MS = Math.min(1500, POLL_INTERVAL_MS)

const SWEEP_INTERVAL_MS = 24 * 60 * 60_000

interface PollerState {
  timer: NodeJS.Timeout | null
  localTimer: NodeJS.Timeout | null
  sweepTimer: NodeJS.Timeout | null
  sweepFirst: NodeJS.Timeout | null
  running: boolean
  localRunning: boolean
  started: boolean
  booted: boolean
  closed: boolean
}

const state = globalState<PollerState>('poller', () => {
  return {
    timer: null,
    localTimer: null,
    sweepTimer: null,
    sweepFirst: null,
    running: false,
    localRunning: false,
    started: false,
    booted: false,
    closed: false,
  }
})

/** Starts the singleton poller. A stopped poller never starts again. */
export function startPoller(): void {
  if (state.started || state.closed) {
    return
  }

  state.started = true

  void boot().catch((error) => {
    state.started = false
    console.error('[unplatform-ai] poller boot failed', error)
  })
}

/** True once boot finished: dirs, cleanup, reconcile and grace resume. */
export function isBooted(): boolean {
  return state.booted
}

/** Stops poll, sweep and download intake. Safe to call many times. */
export function stopPoller(): void {
  state.closed = true
  state.started = false
  state.booted = false

  if (state.timer) {
    clearInterval(state.timer)
  }

  if (state.localTimer) {
    clearInterval(state.localTimer)
  }

  if (state.sweepTimer) {
    clearInterval(state.sweepTimer)
  }

  if (state.sweepFirst) {
    clearTimeout(state.sweepFirst)
  }

  state.timer = null
  state.localTimer = null
  state.sweepTimer = null
  state.sweepFirst = null
  stopDownloads()
}

async function boot(): Promise<void> {
  await ensureDirs()
  await cleanupStale()
  assertFfmpeg()
  await reconcile()

  if (state.closed) {
    return
  }

  state.timer = setInterval(() => {
    return void tick()
  }, POLL_INTERVAL_MS)

  state.timer.unref()

  state.localTimer = setInterval(() => {
    return void localTick()
  }, LOCAL_POLL_INTERVAL_MS)

  state.localTimer.unref()
  state.booted = true
  void tick()

  state.sweepFirst = setTimeout(() => {
    return void sweepUnusedRemote()
  }, 60_000)

  state.sweepFirst.unref()

  state.sweepTimer = setInterval(() => {
    return void sweepUnusedRemote()
  }, SWEEP_INTERVAL_MS)

  state.sweepTimer.unref()
}

/** Deletes remote objects and cache files unused for their retention window. */
async function sweepUnusedRemote(): Promise<void> {
  const { deleted, cleared, compat, thumbs } = await runSweeps()

  if (deleted > 0 || cleared > 0 || compat > 0 || thumbs > 0) {
    console.log(
      `[unplatform-ai] remote sweep deleted ${deleted}, cleared ${cleared}, compat ${compat}, thumbs ${thumbs}`,
    )
  }
}

interface SweepTotals {
  deleted: number
  cleared: number
  compat: number
  thumbs: number
}

/** Runs each sweep in its own try block so one failure never skips the others. */
export async function runSweeps(): Promise<SweepTotals> {
  let deleted = 0
  let cleared = 0
  let compat = 0
  let thumbs = 0

  try {
    const remote = await sweepRemote()

    deleted = remote.deleted
    cleared = remote.cleared
  } catch (error) {
    console.error('[unplatform-ai] remote sweep failed', error)
  }

  try {
    compat = await sweepCompatFiles()
  } catch (error) {
    console.error('[unplatform-ai] compat sweep failed', error)
  }

  try {
    thumbs = await sweepThumbs()
  } catch (error) {
    console.error('[unplatform-ai] thumbs sweep failed', error)
  }

  return { deleted, cleared, compat, thumbs }
}

function isLocalRun(record: GenerationRecord): boolean {
  return isLocalPreset(record.input.presetId)
}

/** Runs elsewhere. Those on this Mac have their own, faster round. */
async function tick(): Promise<void> {
  if (state.running) {
    return
  }

  state.running = true

  try {
    await secretsReady()
    await pollAll(reject(await listActiveGenerations(), isLocalRun))
  } catch (error) {
    console.error('[unplatform-ai] poll tick failed', error)
  } finally {
    state.running = false
  }
}

/** A slow cloud answer never holds this round up. */
async function localTick(): Promise<void> {
  if (state.localRunning) {
    return
  }

  state.localRunning = true

  try {
    await pollAll(filter(await listActiveGenerations(), isLocalRun))
  } catch (error) {
    console.error('[unplatform-ai] local poll failed', error)
  } finally {
    state.localRunning = false
  }
}

async function pollAll(records: GenerationRecord[]): Promise<void> {
  for (let i = 0; i < records.length; i += POLL_PARALLEL) {
    const chunk = records.slice(i, i + POLL_PARALLEL)

    await Promise.all(
      chunk.map((record) => {
        return processById(record.id).catch((error) => {
          console.error(`[unplatform-ai] poll failed for ${record.id}`, error)
        })
      }),
    )
  }
}

/** Re-checks the fresh record inside the lock, so a stale snapshot never overwrites a job. */
export async function processById(id: string): Promise<void> {
  const record = await getGeneration(id)

  if (!record || !isGenerationActiveStatus(record.status)) {
    return
  }

  if (isDownloadQueued(id)) {
    return
  }

  if (!isNonEmptyString(record.job?.id)) {
    await updateGeneration(id, (latest) => {
      if (!needsInterruptFail(latest)) {
        return null
      }

      return {
        ...latest,
        status: 'failed',
        error: interruptText(latest),
        submit: undefined,
      }
    })

    return
  }

  await processRecord(record)
}
