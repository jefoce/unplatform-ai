'use client'

import { useState } from 'react'
import { isEmpty, isNil } from 'lodash-es'

import type { ToolCreateBody } from '@/core/api/tools'
import type { ToolRecord } from '@/core/schemas/tool-record'
import type { DepthMapToolInputs } from '@/core/tools/depth-map'
import type { RESTORE_KINDS } from '@/core/tools/restore'
import type { SMOOTH_MOTION_MODES } from '@/core/tools/smooth-motion'
import { toolKindForRole } from '@/core/tools/tool-catalog'
import type { ToolInputs } from '@/core/tools/tool-inputs'
import type { ToolAvailabilityEntry, ToolRole } from '@/core/tools/tool-types'
import { useHistoryVersionStore } from '@/features/shared/history-version-store'
import { type HistoryItem, isVideoItem, recordSource } from '@/lib/feed/output-items'
import { notifyToolQueued, toastError } from '@/lib/notify'

import { startToolRun, trackToolRun } from './tool-run'
import { findToolVersion } from './tool-run-version'

type ToolRunKind = 'restore' | 'blur' | 'smooth' | 'depth'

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

type ToolOptionValues = Record<string, string | number>

interface RunBodyParams {
  role: ToolRole
  inputs: ToolInputs
  source: ToolAvailabilityEntry | null
  toolOptions: ToolOptionValues
}

interface RunToolParams {
  source: ToolAvailabilityEntry | null
  toolOptions: ToolOptionValues
}

interface RunBlurParams extends RunToolParams {
  strength: number
  focus: number | null
}

interface BlurRunInputs {
  strength: number
  focus?: number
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
 * A video Restore run uses the built-in models only, so it sends no source.
 */
interface RestoreBodyParams {
  item: HistoryItem
  kind: RestoreKind
  run: RunToolParams
}

function restoreBody(params: RestoreBodyParams): RunBodyParams {
  const { item, kind, run } = params

  if (isVideoItem(item)) {
    return { role: 'restore_video', inputs: { kind }, source: null, toolOptions: {} }
  }

  return { role: 'restore', inputs: { kind }, source: run.source, toolOptions: run.toolOptions }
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
      const toolKind = toolKindForRole(body.role)

      if (!isNil(toolKind)) {
        notifyToolQueued({ kind: toolKind, isDuplicate: false })
      }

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
    const { role, inputs, source, toolOptions } = body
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

    if (!isEmpty(toolOptions)) {
      request.toolOptions = toolOptions
    }

    return request
  }

  const runRestore = (kind: RestoreKind, params: RunToolParams) => {
    return run('restore', bodyFor(restoreBody({ item, kind, run: params })))
  }

  const runBlur = (params: RunBlurParams) => {
    const { strength, focus, source, toolOptions } = params
    const inputs: BlurRunInputs = { strength }

    if (!isNil(focus)) {
      inputs.focus = focus
    }

    return run('blur', bodyFor({ role: 'blur_background', inputs, source, toolOptions }))
  }

  const runSmooth = (mode: SmoothMode, params: RunToolParams) => {
    const { source, toolOptions } = params

    return run('smooth', bodyFor({ role: 'smooth_motion', inputs: { mode }, source, toolOptions }))
  }

  const runDepth = (inputs: DepthMapToolInputs) => {
    const isVideo = isVideoItem(item)
    const role: ToolRole = isVideo ? 'depth_map_video' : 'depth_map'

    return run('depth', bodyFor({ role, inputs, source: null, toolOptions: {} }))
  }

  return {
    isRestoreRunning: runningKind === 'restore',
    isBlurRunning: runningKind === 'blur',
    isSmoothRunning: runningKind === 'smooth',
    runRestore,
    runBlur,
    runSmooth,
    runDepth,
  }
}
