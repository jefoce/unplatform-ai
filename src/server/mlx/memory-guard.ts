import 'server-only'

import { execFile } from 'node:child_process'
import os from 'node:os'
import { promisify } from 'node:util'

import { isNil, sumBy } from 'lodash-es'

import { type MlxInstalledModel, mlxWeightsBytes } from '@/core/mlx/installed-model'
import { estimateMlxMemoryBytes, gbText, isH3Base, mlxMemoryLimitBytes } from '@/core/mlx/memory'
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

/** Memory the user accepted swap for, by run. In memory only, so a restart asks again. */
const accepted = globalState('mlxSwapAcceptedBytes', () => {
  return new Map<string, number>()
})

function runKey(params: MlxRun): string {
  const { model, width, height, seconds } = params

  return [model.id, width, height, seconds ?? 0].join(':')
}

export function allowSwap(params: MlxRun): void {
  accepted.set(runKey(params), estimateMlxMemoryBytes(runShapeOf(params)))
}

/** A LoRA, a precision or references can make the same size need more. That asks again. */
export function isSwapAllowed(params: MlxRun): boolean {
  const bytes = accepted.get(runKey(params)) ?? 0

  return estimateMlxMemoryBytes(runShapeOf(params)) <= bytes
}

/** Where the usual way would swap, the layers of the model come from the disk instead. */
export function runShapeOf(params: MlxRun): MlxRunShape {
  if (!isNil(params.isStreamed)) {
    return { ...residentShapeOf(params), isStreamed: params.isStreamed }
  }

  return shapeWithin(params, memoryLimitBytes())
}

/** The same run, in the way that fits what is free right now. */
export function fitToMemory<T extends MlxRun>(params: T, freeBytes: number): T {
  return { ...params, isStreamed: shapeWithin(params, freeBytes).isStreamed }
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

/** Free memory, plus what a loaded model gives back or reuses. */
export async function freeForMlxBytes(loadedBytes: number): Promise<number> {
  const free = (await readFreeMemory()) + loadedBytes

  return Math.min(free, memoryLimitBytes())
}

/**
 * The window warns before a run. This holds a run that never showed the warning,
 * because memory filled up while it waited or the request came from elsewhere.
 */
export async function assertNoSwap(params: MlxRun, loadedBytes: number): Promise<void> {
  const needed = estimateMlxMemoryBytes(runShapeOf(params))
  const free = await freeForMlxBytes(loadedBytes)

  if (needed > free) {
    throw new Error(
      `Not enough memory. This run needs about ${gbText(needed)} and ${gbText(free)} is free, so the Mac would use swap. Generate again to decide.`,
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
