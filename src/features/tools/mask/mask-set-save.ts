import type { MaskSlot } from '@/core/tools/mask/masks'
import { saveMaskSet } from '@/lib/api/tools'

import { encodeMask } from './mask-encode'

interface SaveMaskSlotsParams {
  recordId: string
  versionId: string | null
  width: number
  height: number
  slots: MaskSlot[]
}

async function saveMaskSlots(params: SaveMaskSlotsParams): Promise<void> {
  const { recordId, versionId, width, height, slots } = params

  const masks = await Promise.all(
    slots.map((slot) => {
      return encodeMask({
        mask: slot.mask ?? new Uint8Array(width * height),
        width,
        height,
      })
    }),
  )

  await saveMaskSet({ recordId, versionId, masks })
}

export type MaskSave = (params: SaveMaskSlotsParams) => Promise<void>

export function createMaskSaveQueue(): MaskSave {
  let queue: Promise<void> = Promise.resolve()

  return (params) => {
    const run = queue.then(() => {
      return saveMaskSlots(params)
    })

    // Keep the queue usable after a failed save. The caller still sees the rejection.
    queue = run.catch(() => {})

    return run
  }
}
