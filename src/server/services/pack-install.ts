import 'server-only'

import { setTimeout as sleep } from 'node:timers/promises'

import { isNil } from 'lodash-es'

import {
  type PackInstallBody,
  type PackInstallResult,
  packInstallResult,
  type PackInstallStatus,
} from '@/core/api/pack-install'
import { PACK_INSTALL_WAIT_MS, PACK_POLL_MS, PACK_RESTART_WAIT_MS } from '@/core/constants'

import { HttpError } from '../errors'
import { normalizeBaseUrl } from '../repos/endpoints'
import { isBlockedEndpointUrl } from './endpoint-test-http'
import {
  installOutcome,
  isComfyIdle,
  isComfyRunning,
  isManagerIdle,
  isManagerRunning,
  type PackState,
  packState,
  queueInstall,
  requestRestart,
  startQueue,
} from './pack-manager'

/** One install per ComfyUI, shared by every window and click. */
const running = new Map<string, Promise<PackInstallStatus>>()

/** Manager tasks that had not finished. The next click asks about them instead of starting again. */
const openTasks = new Map<string, string>()

/** Waits for Manager. A task that takes too long stays known, it may still succeed. */
async function waitForInstall(baseUrl: string, taskId: string): Promise<PackInstallStatus | null> {
  const deadline = Date.now() + PACK_INSTALL_WAIT_MS

  while (Date.now() < deadline) {
    const outcome = await installOutcome(baseUrl, taskId)

    if (outcome !== 'unlisted' && outcome !== 'unclear') {
      openTasks.delete(baseUrl)

      if (outcome === 'installed') {
        return null
      }

      return outcome
    }

    await sleep(PACK_POLL_MS)
  }

  return 'working'
}

/**
 * Finds the task of an earlier try. It is forgotten only when Manager says that it has nothing to do
 * and then that it has no result for the task. An answer that cannot be read proves neither.
 */
async function openTask(baseUrl: string): Promise<string | null> {
  const taskId = openTasks.get(baseUrl)

  if (isNil(taskId)) {
    return null
  }

  // In this order: a task that finishes in between is in the history by the second question.
  if ((await isManagerIdle(baseUrl)) && (await installOutcome(baseUrl, taskId)) === 'unlisted') {
    openTasks.delete(baseUrl)

    return null
  }

  return taskId
}

/** Installs the pack. Null means it is on disk and ComfyUI has to restart. */
async function runInstall(baseUrl: string): Promise<PackInstallStatus | null> {
  // A task that was accepted but never started counts as pending, so start before looking.
  if (openTasks.has(baseUrl)) {
    await startQueue(baseUrl)
  }

  let taskId = await openTask(baseUrl)

  if (isNil(taskId)) {
    taskId = `unplatform-ai-${crypto.randomUUID()}`
    const queued = await queueInstall(baseUrl, taskId)

    if (queued === 'refused' || queued === 'failed') {
      return queued
    }

    // Remembered before the next call, which can fail while Manager already has the task.
    openTasks.set(baseUrl, taskId)

    if (queued === 'unclear' || (await startQueue(baseUrl)) !== 'queued') {
      return 'working'
    }
  }

  return waitForInstall(baseUrl, taskId)
}

const SETTLED: ReadonlySet<PackState> = new Set([
  'ready',
  'lan-off',
  'token',
  'outdated',
  'incompatible',
])

function isSettled(state: PackState): state is Exclude<PackState, 'missing' | 'unknown'> {
  return SETTLED.has(state)
}

/** Restarts only an idle ComfyUI. Someone else may be using it. */
async function restart(baseUrl: string): Promise<PackInstallStatus> {
  // ComfyUI has no "restart when idle", so this check comes right before the restart.
  if (!(await isComfyIdle(baseUrl)) || !(await requestRestart(baseUrl))) {
    return 'restart'
  }

  const deadline = Date.now() + PACK_RESTART_WAIT_MS

  while (Date.now() < deadline) {
    await sleep(PACK_POLL_MS)
    const state = await packState(baseUrl)

    if (isSettled(state)) {
      return state
    }
  }

  return 'restart'
}

async function install(baseUrl: string): Promise<PackInstallStatus> {
  if (!(await isComfyRunning(baseUrl))) {
    return 'offline'
  }

  const state = await packState(baseUrl)

  if (state !== 'missing') {
    return state
  }

  if (!(await isManagerRunning(baseUrl))) {
    return 'no-manager'
  }

  return (await runInstall(baseUrl)) ?? restart(baseUrl)
}

/** Asks the Manager inside a running ComfyUI to install our pack, then restarts ComfyUI. */
export async function installPack(params: PackInstallBody): Promise<PackInstallResult> {
  const baseUrl = normalizeBaseUrl(params.baseUrl)

  if (isBlockedEndpointUrl(baseUrl)) {
    throw new HttpError(400, 'Endpoint URL is not allowed')
  }

  let current = running.get(baseUrl)

  if (isNil(current)) {
    current = install(baseUrl).finally(() => {
      running.delete(baseUrl)
    })

    running.set(baseUrl, current)
  }

  return packInstallResult(await current)
}
