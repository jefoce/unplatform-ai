'use client'

import { useState } from 'react'
import { isEmpty, isNil } from 'lodash-es'

import type { ToolCreateBody } from '@/core/api/tools'
import {
  toolBindingForCreate,
  type ToolRecord,
  toolSourceForCreate,
} from '@/core/schemas/tool-record'
import type { DepthMapToolInputs } from '@/core/tools/depth-map'
import type { RESTORE_KINDS } from '@/core/tools/restore'
import type { SMOOTH_MOTION_MODES } from '@/core/tools/smooth-motion'
import { toolKindForRole } from '@/core/tools/tool-catalog'
import { type ToolInputs, ToolInputsSchema } from '@/core/tools/tool-inputs'
import { buildToolOptions } from '@/core/tools/tool-option-request'
import type { ToolOptionValue } from '@/core/tools/tool-option-spec-types'
import type { ToolAvailabilityEntry, ToolRole } from '@/core/tools/tool-types'
import { useHistoryVersionStore } from '@/features/shared/history-version-store'
import { type HistoryItem, isVideoItem, recordSource } from '@/lib/feed/history-item'
import { notifyToolQueued, toastError } from '@/lib/notify'

import { startToolRun } from './tool-run'
import { trackToolRun } from './tool-run-track'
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

type ToolOptionValues = Record<string, ToolOptionValue>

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

interface RestoreBodyParams {
  item: HistoryItem
  kind: RestoreKind
  run: RunToolParams
}

function restoreBody(params: RestoreBodyParams): RunBodyParams {
  const { item, kind, run } = params
  const isVideo = isVideoItem(item)
  const role: ToolRole = isVideo ? 'restore_video' : 'restore'

  const toolOptions = buildToolOptions({
    kind: 'restore',
    source: run.source,
    inputs: { kind },
    extraValues: run.toolOptions,
  })

  return { role, inputs: { kind }, source: run.source, toolOptions: toolOptions ?? {} }
}

interface RunBodyForParams {
  item: HistoryItem
  versionId: string | null
  body: RunBodyParams
}

function runBodyFor(params: RunBodyForParams): ToolCreateBody {
  const { item, versionId, body } = params
  const { role, inputs, source, toolOptions } = body
  const engine = source?.engine === 'custom' ? 'custom' : 'builtin'
  const binding = bindingOf(source)

  if (role === 'unknown') {
    throw new Error('Unsupported tool role')
  }

  const parsed = ToolInputsSchema.safeParse(inputs)

  if (!parsed.success) {
    throw new Error('Unsupported tool inputs')
  }

  const request: ToolCreateBody = {
    role,
    engine,
    source: toolSourceForCreate(recordSource(item)),
    fromVersionId: versionId,
    inputs: parsed.data,
  }

  if (!isNil(binding)) {
    request.binding = toolBindingForCreate(binding)
  }

  if (!isEmpty(toolOptions)) {
    request.toolOptions = toolOptions
  }

  return request
}

interface RunToolActionParams {
  kind: ToolRunKind
  body: ToolCreateBody
  item: HistoryItem
  setRunningKind: (kind: ToolRunKind | null) => void
}

async function runToolAction(params: RunToolActionParams): Promise<ToolRunResult | null> {
  const { kind, body, item, setRunningKind } = params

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

/**
 * Runs Restore, Blur and Smooth motion through the tool queue.
 * The finished record carries the panel outcome and message.
 */
export function useToolRuns(params: ToolRunsParams) {
  const { item, versionId } = params
  const [runningKind, setRunningKind] = useState<ToolRunKind | null>(null)

  const run = (kind: ToolRunKind, body: ToolCreateBody): Promise<ToolRunResult | null> => {
    return runToolAction({ kind, body, item, setRunningKind })
  }

  const bodyFor = (body: RunBodyParams): ToolCreateBody => {
    return runBodyFor({ item, versionId, body })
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

    const derived = buildToolOptions({
      kind: 'blur_background',
      source,
      inputs,
      extraValues: toolOptions,
    })

    return run(
      'blur',
      bodyFor({ role: 'blur_background', inputs, source, toolOptions: derived ?? {} }),
    )
  }

  const runSmooth = (mode: SmoothMode, params: RunToolParams) => {
    const { source, toolOptions } = params

    const derived = buildToolOptions({
      kind: 'smooth_motion',
      source,
      inputs: { mode },
      extraValues: toolOptions,
    })

    return run(
      'smooth',
      bodyFor({ role: 'smooth_motion', inputs: { mode }, source, toolOptions: derived ?? {} }),
    )
  }

  const runDepth = (inputs: DepthMapToolInputs, params: RunToolParams) => {
    const { source, toolOptions } = params
    const isVideo = isVideoItem(item)
    const role: ToolRole = isVideo ? 'depth_map_video' : 'depth_map'

    const derived = buildToolOptions({
      kind: 'depth_map',
      source,
      inputs,
      extraValues: toolOptions,
    })

    return run('depth', bodyFor({ role, inputs, source, toolOptions: derived ?? {} }))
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
