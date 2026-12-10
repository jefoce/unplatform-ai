import { isNil } from 'lodash-es'

import { MASK_FEATHER_MAX_PX, MASK_GROW_MAX_PX } from '@/core/constants'
import { isOneOf } from '@/core/guards'
import { featherMask, growMask, shrinkMask } from '@/core/tools/mask/mask-ops'
import { applyMaskStamp, getMaskStamp } from '@/core/tools/mask/mask-stamp'
import { type MaskPoint, strokeDabs, strokeSpacing } from '@/core/tools/mask/mask-stroke'
import { type MaskWorkerReply, MaskWorkerReplySchema } from '@/core/tools/mask/mask-worker-protocol'

const HEAVY_MASK_OPERATIONS = ['grow', 'shrink', 'feather'] as const

/**
 * One fresh worker after a crash, then the page session runs on the main thread.
 */
const MAX_WORKER_RESTARTS = 1

export type HeavyMaskOperation = (typeof HEAVY_MASK_OPERATIONS)[number]

interface HeavyMaskParams {
  operation: HeavyMaskOperation
  mask: Uint8Array
  width: number
  height: number
  px: number
}

export interface RasterStrokeParams {
  mask: Uint8Array
  width: number
  height: number
  points: readonly MaskPoint[]
  radius: number
  hardness: number
  isErase: boolean
}

interface PendingWork {
  resolve: (mask: Uint8Array) => void
  reject: (error: Error) => void
}

const OPERATIONS = {
  grow: growMask,
  shrink: shrinkMask,
  feather: featherMask,
} satisfies Record<HeavyMaskOperation, (params: HeavyMaskParams) => Uint8Array>

let worker: Worker | null = null
let restarts = 0
let isWorkerBroken = false
let nextId = 1
const pending = new Map<number, PendingWork>()

export function isHeavyMaskOperation(value: string): value is HeavyMaskOperation {
  return isOneOf(HEAVY_MASK_OPERATIONS, value)
}

function settle(reply: MaskWorkerReply): void {
  const work = pending.get(reply.id)

  if (isNil(work)) {
    return
  }

  pending.delete(reply.id)

  if (reply.ok) {
    work.resolve(new Uint8Array(reply.mask))

    return
  }

  work.reject(new Error(reply.error))
}

function failAll(error: Error): void {
  for (const work of pending.values()) {
    work.reject(error)
  }

  pending.clear()
}

function handleMessage(event: MessageEvent): void {
  const parsed = MaskWorkerReplySchema.safeParse(event.data)

  if (parsed.success) {
    settle(parsed.data)
  }
}

function workerOf(): Worker | null {
  if (typeof Worker === 'undefined' || isWorkerBroken) {
    return null
  }

  if (!isNil(worker)) {
    return worker
  }

  const created = new Worker('/mask-worker.js')

  created.addEventListener('message', handleMessage)

  created.addEventListener('error', () => {
    created.terminate()

    if (worker === created) {
      worker = null
    }

    restarts += 1

    if (restarts > MAX_WORKER_RESTARTS) {
      isWorkerBroken = true
    }

    failAll(new Error('mask worker failed'))
  })

  worker = created

  return created
}

function runLocal(params: HeavyMaskParams): Uint8Array {
  return OPERATIONS[params.operation](params)
}

function runStampLocal(params: RasterStrokeParams): Uint8Array {
  const { mask, width, height, points, radius, hardness, isErase } = params
  const stamp = getMaskStamp({ radius, hardness })

  for (const point of strokeDabs({ points, spacing: strokeSpacing(radius) })) {
    applyMaskStamp({ mask, width, height, stamp, x: point.x, y: point.y, isErase })
  }

  return mask
}

/**
 * Rasterizes one finished stroke into the full-resolution mask.
 * Runs in the worker when available, otherwise on a copy on the main thread.
 */
export function rasterizeMaskStroke(params: RasterStrokeParams): Promise<Uint8Array> {
  const copy = params.mask.slice()
  const instance = workerOf()

  if (isNil(instance)) {
    return Promise.resolve(runStampLocal({ ...params, mask: copy }))
  }

  const stamp = getMaskStamp({ radius: params.radius, hardness: params.hardness })
  const points = strokeDabs({ points: params.points, spacing: strokeSpacing(params.radius) })
  const alpha = stamp.alpha.slice()
  const id = nextId

  nextId += 1

  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject })

    try {
      instance.postMessage(
        {
          id,
          operation: 'stamp',
          mask: copy.buffer,
          alpha: alpha.buffer,
          width: params.width,
          height: params.height,
          side: stamp.side,
          radius: stamp.radius,
          isErase: params.isErase,
          points: points.map((point) => {
            return [point.x, point.y]
          }),
        },
        [copy.buffer, alpha.buffer],
      )
    } catch {
      pending.delete(id)
      resolve(runStampLocal({ ...params, mask: copy }))
    }
  })
}

/**
 * Runs grow, shrink or feather off the main thread.
 * Falls back to the same core function when no worker is available.
 */
export function runHeavyMaskOperation(params: HeavyMaskParams): Promise<Uint8Array> {
  const instance = workerOf()

  if (isNil(instance)) {
    return Promise.resolve(runLocal(params))
  }

  const id = nextId
  const copy = params.mask.slice()
  const max = params.operation === 'feather' ? MASK_FEATHER_MAX_PX : MASK_GROW_MAX_PX

  nextId += 1

  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject })

    try {
      instance.postMessage(
        {
          id,
          operation: params.operation,
          mask: copy.buffer,
          width: params.width,
          height: params.height,
          px: Math.min(Math.floor(params.px), max),
        },
        [copy.buffer],
      )
    } catch {
      pending.delete(id)
      resolve(runLocal(params))
    }
  })
}
