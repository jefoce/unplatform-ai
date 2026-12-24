import 'server-only'

import { execFile } from 'node:child_process'
import os from 'node:os'
import { promisify } from 'node:util'

import { isNil, sumBy } from 'lodash-es'

import type { MlxAcceptedMemory } from '@/core/api/mlx'
import { type MlxInstalledModel, mlxWeightsBytes } from '@/core/mlx/installed-model'
import { estimateMlxMemoryBytes, gbText, isH3Base, mlxMemoryLimitBytes } from '@/core/mlx/memory'
import { memoryIssueOf, type MlxMemoryView } from '@/core/mlx/memory-view'
import { isEnlargedSize } from '@/core/mlx/model-options'
import { type MlxRunChoice, runSettingsOf } from '@/core/mlx/model-variant'
import type { MlxRunShape } from '@/core/mlx/run-shape'
import { canStreamRun, fitRunShape } from '@/core/mlx/streaming'

import { globalState } from '../global-state'
import { readMlxMemoryLimitGb } from '../settings/store'
import { readFreeMemory } from '../tools/onnx/memory-probe'

const run = promisify(execFile)

const GB = 1_000_000_000

/** Precision of a model as published. */
const FULL_BITS = 16

const PRESSURE_CHECK_MS = 2000

/** macOS reports 1 normal, 2 warning, 4 critical. */
const PRESSURE_KEY = 'kern.memorystatus_vm_pressure_level'
const PRESSURE_CRITICAL = 4

/** A short spike is normal while a model loads. */
const CRITICAL_CHECKS_MAX = 3

export interface MlxRun {
  model: MlxInstalledModel
  width: number
  height: number
  seconds: number | null
  choice: MlxRunChoice
  hasReferences: boolean

  /** Set once a run is about to start. Before that the limit of the Mac decides. */
  isStreamed?: boolean
}

/** What the user accepted, by run. In memory only, so a restart asks again. */
const accepted = globalState('mlxAcceptedMemory', () => {
  return new Map<string, MlxAcceptedMemory>()
})

function runKey(params: MlxRun): string {
  const { model, width, height, seconds } = params

  return [model.id, width, height, seconds ?? 0].join(':')
}

/** Holds for the amount the window showed. A run that turns out larger asks again. */
export function acceptMemory(params: MlxRun, shown: MlxAcceptedMemory): void {
  accepted.set(runKey(params), shown)
}

/** An older answer says nothing about a new limit. */
export function forgetAcceptedMemory(): void {
  accepted.clear()
}

/** A LoRA, a precision or references can make the same size need more. That asks again. */
export function acceptedMemoryOf(params: MlxRun): MlxAcceptedMemory | null {
  const shown = accepted.get(runKey(params))

  if (isNil(shown) || estimateMlxMemoryBytes(runShapeOf(params)) > shown.bytes) {
    return null
  }

  return shown
}

/** Where the usual way would swap, the layers of the model come from the disk instead. */
export function runShapeOf(params: MlxRun): MlxRunShape {
  if (!isNil(params.isStreamed)) {
    return { ...residentShapeOf(params), isStreamed: params.isStreamed }
  }

  return shapeWithin(params, memoryLimitBytes())
}

/** The same run, in the way that fits the budget. */
export function fitToMemory<T extends MlxRun>(params: T, budgetBytes: number): T {
  return { ...params, isStreamed: shapeWithin(params, budgetBytes).isStreamed }
}

function shapeWithin(params: MlxRun, budgetBytes: number): MlxRunShape {
  const { base, loadBits, isUnverified } = params.model
  const hasReferences = hasReferenceModel(params)
  const canStream = canStreamRun({ base, loadBits, isUnverified, hasReferenceModel: hasReferences })

  return fitRunShape({ shape: residentShapeOf(params), budgetBytes, canStream })
}

/** The version for references is read in another way, which always keeps it in memory. */
function hasReferenceModel(params: MlxRun): boolean {
  return params.choice.addOns.some((addOn) => {
    return addOn.lora?.role === 'reference-model'
  })
}

function residentShapeOf(params: MlxRun): MlxRunShape {
  const { model, width, height, seconds } = params

  return {
    kind: model.kind,
    base: model.base,
    weightsBytes: loadedBytes(params),
    adapterBytes: adapterBytesOf(params),
    isEnlarged: isEnlargedSize(model.base, width * height),
    width,
    height,
    seconds,
    hasReferences: params.hasReferences,
    decoder: runSettingsOf(model, params.choice).decoder,
    isH3: isH3Base(model.base),
    isStreamed: false,
  }
}

/** LoRAs and add-ons. They stay in memory when the layers of the model do not. */
function adapterBytesOf(params: MlxRun): number {
  const { loras, addOns } = params.choice

  const models = [
    ...addOns,
    ...loras.map((lora) => {
      return lora.model
    }),
  ]

  return sumBy(models, (model) => {
    return mlxWeightsBytes(model.files)
  })
}

/** Precision is reduced while loading, so the files can be larger than what stays in memory. */
function loadedBytes(params: MlxRun): number {
  const { model, choice } = params
  const share = (model.loadBits ?? FULL_BITS) / FULL_BITS

  const loraBytes = sumBy(choice.loras, (lora) => {
    return mlxWeightsBytes(lora.model.files)
  })

  return mlxWeightsBytes(model.files) * share + loraBytes
}

/** Above this a Mac has to swap whatever else runs. */
export function memoryMaxBytes(): number {
  return mlxMemoryLimitBytes(os.totalmem())
}

/** The same, or less when the user wants to keep memory for other apps. */
export function memoryLimitBytes(): number {
  const chosen = readMlxMemoryLimitGb()

  if (isNil(chosen)) {
    return memoryMaxBytes()
  }

  return Math.min(chosen * GB, memoryMaxBytes())
}

/** What there is for a run, with what a loaded model gives back or reuses. */
export async function memoryForRun(
  loadedBytes: number,
): Promise<Omit<MlxMemoryView, 'neededBytes'>> {
  const free = (await readFreeMemory()) + loadedBytes

  return { freeBytes: Math.min(free, memoryMaxBytes()), limitBytes: memoryLimitBytes() }
}

export function memoryViewOf(
  params: MlxRun,
  room: Omit<MlxMemoryView, 'neededBytes'>,
): MlxMemoryView {
  return { neededBytes: estimateMlxMemoryBytes(runShapeOf(params)), ...room }
}

/**
 * The window warns before a run. This holds a run that never showed the warning,
 * because memory filled up while it waited or the request came from elsewhere.
 * Someone who only agreed to pass their own limit has not agreed to swap.
 */
export function assertMemory(view: MlxMemoryView, shown: MlxAcceptedMemory | null): void {
  const issue = memoryIssueOf(view)

  if (shown?.hasSwap === true || (issue === 'limit' && !isNil(shown))) {
    return
  }

  const needed = gbText(view.neededBytes)

  if (issue === 'swap') {
    throw new Error(
      `Not enough memory. This run needs about ${needed} and ${gbText(view.freeBytes)} is free, so the Mac would use swap. Generate again to decide.`,
    )
  }

  if (issue === 'limit') {
    throw new Error(
      `Not enough memory. This run needs about ${needed}, more than your limit of ${gbText(view.limitBytes)} in Settings > Engine. Generate again to decide.`,
    )
  }
}

export function outOfMemoryError(): Error {
  return new Error(
    'Not enough memory. Other apps took the memory during the run, so it was stopped before heavy swap.',
  )
}

/** Calls back once when macOS stays critically low on memory. Returns a stop function. */
export function watchMemoryPressure(onCritical: () => void): () => void {
  let criticalChecks = 0

  const timer = setInterval(() => {
    void readPressure().then((level) => {
      criticalChecks += 1

      if (level < PRESSURE_CRITICAL) {
        criticalChecks = 0
      }

      if (criticalChecks === CRITICAL_CHECKS_MAX) {
        clearInterval(timer)
        onCritical()
      }
    })
  }, PRESSURE_CHECK_MS)

  timer.unref()

  return () => {
    clearInterval(timer)
  }
}

async function readPressure(): Promise<number> {
  try {
    const { stdout } = await run('/usr/sbin/sysctl', ['-n', PRESSURE_KEY])

    return Number(stdout)
  } catch {
    return 0
  }
}
