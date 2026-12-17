'use client'

import { isNil } from 'lodash-es'
import { create } from 'zustand'

import {
  TOOL_ACTIVITY_PHASES,
  type ToolActivity,
  toolActivityKey,
  type ToolActivityPhase,
} from '@/core/tools/tool-activity'
import type { ToolKind } from '@/core/tools/tool-kind'
import { formatEtaShort } from '@/lib/format'

const IDLE: ToolActivity = { phase: 'idle', updatedAt: 0 }

const ACTIVE_PHASES: ToolActivityPhase[] = TOOL_ACTIVITY_PHASES.filter((phase) => {
  return phase !== 'idle' && phase !== 'failed'
})

interface ToolActivityState {
  byKey: Record<string, ToolActivity>
}

export interface ToolActivityOwner {
  toolKind: ToolKind
  recordId: string
}

interface SetToolActivityParams extends ToolActivityOwner {
  activity: ToolActivity
}

interface ToolActivityTextParams {
  activity: ToolActivity
  label: string
}

export const useToolActivityStore = create<ToolActivityState>()(() => {
  return { byKey: {} }
})

function sameActivity(left: ToolActivity | undefined, right: ToolActivity): boolean {
  if (isNil(left)) {
    return false
  }

  return (
    left.phase === right.phase &&
    left.percent === right.percent &&
    left.etaSeconds === right.etaSeconds &&
    left.position === right.position &&
    left.message === right.message
  )
}

/**
 * Writes the one status for a tool kind and record.
 */
export function setToolActivity(params: SetToolActivityParams): void {
  const { activity, ...owner } = params
  const key = toolActivityKey(owner)
  const current = useToolActivityStore.getState().byKey[key]

  if (sameActivity(current, activity)) {
    return
  }

  useToolActivityStore.setState((state) => {
    return { byKey: { ...state.byKey, [key]: activity } }
  })
}

/**
 * Drops the status back to idle for a tool kind and record.
 */
export function clearToolActivity(owner: ToolActivityOwner): void {
  const key = toolActivityKey(owner)
  const { [key]: removed, ...rest } = useToolActivityStore.getState().byKey

  if (isNil(removed)) {
    return
  }

  useToolActivityStore.setState({ byKey: rest })
}

/**
 * Live status of one tool on one record.
 */
export function useToolActivity(owner: ToolActivityOwner): ToolActivity {
  const key = toolActivityKey(owner)

  return useToolActivityStore((state) => {
    return state.byKey[key] ?? IDLE
  })
}

export function isActiveActivity(activity: ToolActivity): boolean {
  return ACTIVE_PHASES.includes(activity.phase)
}

interface ActivityTarget {
  recordId: string | null
}

interface ToolActivityOwnerOfParams {
  toolKind: ToolKind
  target: ActivityTarget | null | undefined
}

/**
 * Status owner for a tool and an optional mask target.
 */
export function toolActivityOwnerOf(
  params: ToolActivityOwnerOfParams,
): ToolActivityOwner | undefined {
  const { toolKind, target } = params

  if (isNil(target) || isNil(target.recordId)) {
    return undefined
  }

  return { toolKind, recordId: target.recordId }
}

function percentText(activity: ToolActivity): string {
  return `${String(Math.round(activity.percent ?? 0))}%`
}

function ordinalOf(value: number): string {
  const mod100 = value % 100

  if (mod100 >= 11 && mod100 <= 13) {
    return `${String(value)}th`
  }

  const mod10 = value % 10

  if (mod10 === 1) {
    return `${String(value)}st`
  }

  if (mod10 === 2) {
    return `${String(value)}nd`
  }

  if (mod10 === 3) {
    return `${String(value)}rd`
  }

  return `${String(value)}th`
}

function waitingText(activity: ToolActivity): string {
  if (isNil(activity.position)) {
    return 'Waiting'
  }

  return `Waiting · ${ordinalOf(activity.position)}`
}

/**
 * Button text for a tool status, in the words the action uses.
 */
export function toolActivityTextOf(params: ToolActivityTextParams): string {
  const { activity, label } = params

  if (activity.phase === 'downloading') {
    if (isNil(activity.percent)) {
      return 'Downloading'
    }

    return `Downloading ${percentText(activity)}`
  }

  if (activity.phase === 'waiting') {
    return waitingText(activity)
  }

  if (activity.phase === 'running') {
    if (isNil(activity.percent) || activity.percent <= 0) {
      return label
    }

    if (isNil(activity.etaSeconds)) {
      return `${label} ${percentText(activity)}`
    }

    return `${label} ${percentText(activity)} · ${formatEtaShort(activity.etaSeconds)}`
  }

  if (activity.phase === 'failed') {
    return activity.message ?? label
  }

  return label
}
