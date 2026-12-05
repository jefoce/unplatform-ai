import 'server-only'

import { isNil } from 'lodash-es'

import type { InferInput } from './infer-protocol'

interface InferPost {
  message: Record<string, unknown>
  transfer: ArrayBuffer[]
}

/**
 * Builds the child message for one tensor inference.
 * The data views are transferred, never copied.
 */
export function inferMessage(input: InferInput, modelPath: string): InferPost {
  const bytes = new Uint8Array(input.data)

  const message: Record<string, unknown> = {
    modelPath,
    kind: input.kind,
    width: input.width,
    height: input.height,
    size: input.size,
    multipleOf: input.multipleOf,
    resample: input.resample,
    mean: input.mean,
    std: input.std,
    scale: input.scale,
    timestep: input.timestep,
    data: bytes.buffer,
  }

  const transfer: ArrayBuffer[] = [bytes.buffer]

  if (!isNil(input.mask)) {
    const mask = new Uint8Array(input.mask)

    message.mask = mask.buffer
    transfer.push(mask.buffer)
  }

  if (!isNil(input.data2)) {
    const data2 = new Uint8Array(input.data2)

    message.data2 = data2.buffer
    transfer.push(data2.buffer)
  }

  return { message, transfer }
}
