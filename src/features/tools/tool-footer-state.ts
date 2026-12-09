'use client'

import { isNil } from 'lodash-es'

import type { ToolActivity } from '@/core/tools/tool-activity'
import type { ToolKind } from '@/core/tools/tool-kind'
import { isRunActive } from '@/core/tools/tool-types'

import { isActiveActivity, toolActivityTextOf, useToolActivity } from './tool-activity-store'
import { latestToolRunOfKind, useToolRunTick } from './tool-run-status'
import type { ToolRunView } from './tool-run-types'

interface UseToolFooterStateParams {
  toolKind: ToolKind | null
  recordId: string | null
  label: string
}

export interface ToolFooterState {
  activity: ToolActivity
  text: string
  message: string | null
  isActive: boolean
  isFailed: boolean
  run: ToolRunView | null
}

const FAILED_MESSAGE = 'The tool run failed'

/**
 * Activity built from the run, used when the shared store has no live entry.
 */
function activityOfRun(run: ToolRunView): ToolActivity {
  if (run.status === 'waiting') {
    return { phase: 'waiting', message: run.waitingFor ?? undefined, updatedAt: Date.now() }
  }

  if (run.status === 'saving') {
    return { phase: 'running', percent: undefined, updatedAt: Date.now() }
  }

  return {
    phase: 'running',
    percent: run.progress ?? undefined,
    etaSeconds: run.etaSeconds ?? undefined,
    updatedAt: Date.now(),
  }
}

function hasActiveRun(run: ToolRunView | null): run is ToolRunView {
  return !isNil(run) && isRunActive(run.status)
}

/**
 * The store activity while it is live, else one built from the tracked run.
 */
function footerActivityOf(storeActivity: ToolActivity, run: ToolRunView | null): ToolActivity {
  if (isActiveActivity(storeActivity)) {
    return storeActivity
  }

  if (hasActiveRun(run)) {
    return activityOfRun(run)
  }

  return storeActivity
}

/**
 * One footer state from the shared tool activity.
 * Idle, downloading, waiting, running and failed all read the same store.
 */
export function useToolFooterState(params: UseToolFooterStateParams): ToolFooterState {
  const { toolKind, recordId, label } = params

  useToolRunTick()

  // A missing owner never matches a real run, so the footer stays idle.
  const storeActivity = useToolActivity({
    toolKind: toolKind ?? 'upscale',
    recordId: recordId ?? '',
  })

  let run: ToolRunView | null = null

  if (!isNil(toolKind) && !isNil(recordId)) {
    run = latestToolRunOfKind({ recordId, toolKind })
  }

  const activity = footerActivityOf(storeActivity, run)
  const isActive = isActiveActivity(activity)
  const isFailed = activity.phase === 'failed'
  let text = label
  let message: string | null = null

  if (isActive) {
    text = toolActivityTextOf({ activity, label })
  }

  if (isFailed) {
    message = activity.message ?? FAILED_MESSAGE
  }

  return { activity, text, message, isActive, isFailed, run }
}
