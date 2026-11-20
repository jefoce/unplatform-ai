import { isNil } from 'lodash-es'
import type { Dispatch, SetStateAction } from 'react'

import { createMaskSlots, maskHasContent, type MaskSlot } from '@/core/tools/mask/masks'
import { toastError } from '@/lib/notify'

import { loadMaskBytes } from './mask-raster'
import { useMaskSetStore } from './use-mask-set-store'

export interface MaskLoadState {
  key: string
  slots: MaskSlot[]
  isReady: boolean
}

interface MaskLoadStateParams {
  key: string
  maskKey: string
  width: number
  height: number
}

export function loadStateOf(params: MaskLoadStateParams): MaskLoadState {
  const { key, maskKey, width, height } = params
  let refs: string[] = []

  if (maskKey !== '') {
    refs = maskKey.split('|')
  }

  return {
    key,
    slots: createMaskSlots({ refs, width, height }),
    isReady: refs.length === 0,
  }
}

interface LoadSlotMaskParams {
  slot: MaskSlot
  width: number
  height: number
  key: string
  load: (mask: Uint8Array) => void
  setState: Dispatch<SetStateAction<MaskLoadState>>
}

export async function loadSlotMask(params: LoadSlotMaskParams): Promise<void> {
  const { slot, width, height, key, load, setState } = params
  const ref = slot.ref

  if (isNil(ref)) {
    return
  }

  const mask = await loadMaskBytes({ src: ref, width, height }).catch((error: unknown) => {
    toastError(error)

    return null
  })

  if (isNil(mask)) {
    return
  }

  setState((current) => {
    if (current.key !== key) {
      return current
    }

    return {
      ...current,
      slots: current.slots.map((entry) => {
        if (entry.id !== slot.id) {
          return entry
        }

        return { ...entry, mask, hasContent: maskHasContent(mask) }
      }),
    }
  })

  if (useMaskSetStore.getState().activeId === slot.id) {
    load(mask)
  }
}
