'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'

import type { ToolCreateBody } from '@/core/api/tools'
import type { ToolRecord } from '@/core/schemas/tool-record'
import type { RESTORE_KINDS } from '@/core/tools/restore'
import type { SMOOTH_MOTION_MODES } from '@/core/tools/smooth-motion'
import type { ToolInputs } from '@/core/tools/tool-inputs'
import type { ToolAvailabilityEntry, ToolRole } from '@/core/tools/tool-types'
import { useHistoryVersionStore } from '@/features/shared/history-version-store'
import { type HistoryItem, recordSource } from '@/lib/feed/output-items'
import { toastError } from '@/lib/notify'

import { findToolVersion, startToolRun, trackToolRun } from './tool-run'

type ToolRunKind = 'restore' | 'blur' | 'smooth'

type RestoreKind = (typeof RESTORE_KINDS)[number]

type SmoothMode = (typeof SMOOTH_MOTION_MODES)[number]

export interface ToolRunResult {
  record: ToolRecord
  versionId: string | null
}

interface ToolRunsParams {
  item: HistoryItem
  versionId: string | null
}

interface RunBodyParams {
  role: ToolRole
  inputs: ToolInputs
  source: ToolAvailabilityEntry | null
}

function bindingOf(source: ToolAvailabilityEntry | null) {
  if (isNil(source) || source.engine !== 'custom') {
    return
  }

  return {
    provider: 'custom' as const,
    endpointId: source.endpointId,
    modelId: source.modelId,
    pricing: { mode: 'model' as const, usd: 0 },
  }
}

/**
 * Runs Restore, Blur and Smooth motion through the tool queue.
 * The finished record carries the panel outcome and message.
 */
export function useToolRuns(params: ToolRunsParams) {
  const { item, versionId } = params
  const [runningKind, setRunningKind] = useState<ToolRunKind | null>(null)

  const run = async (kind: ToolRunKind, body: ToolCreateBody): Promise<ToolRunResult | null> => {
    setRunningKind(kind)

    try {
      const started = await startToolRun(body)
      const record = await trackToolRun(started.id).onComplete()
      const versionId = await findToolVersion(record)

      if (!isNil(versionId)) {
        useHistoryVersionStore.getState().openVersion({ recordId: item.recordId, versionId })
      }

      return { record, versionId }
    } catch (error) {
      toastError(error)

      return null
    } finally {
      setRunningKind(null)
    }
  }

  const bodyFor = (body: RunBodyParams): ToolCreateBody => {
    const { role, inputs, source } = body
    const engine = source?.engine ?? 'builtin'
    const binding = bindingOf(source)

    const request: ToolCreateBody = {
      role,
      engine,
      source: recordSource(item),
      fromVersionId: versionId,
      inputs,
    }

    if (!isNil(binding)) {
      request.binding = binding
    }

    return request
  }

  const runRestore = (kind: RestoreKind, source: ToolAvailabilityEntry | null) => {
    return run('restore', bodyFor({ role: 'restore', inputs: { kind }, source }))
  }

  const runBlur = (strength: number, source: ToolAvailabilityEntry | null) => {
    return run('blur', bodyFor({ role: 'blur_background', inputs: { strength }, source }))
  }

  const runSmooth = (mode: SmoothMode, source: ToolAvailabilityEntry | null) => {
    return run('smooth', bodyFor({ role: 'smooth_motion', inputs: { mode }, source }))
  }

  return {
    isRestoreRunning: runningKind === 'restore',
    isBlurRunning: runningKind === 'blur',
    isSmoothRunning: runningKind === 'smooth',
    runRestore,
    runBlur,
    runSmooth,
  }
}
