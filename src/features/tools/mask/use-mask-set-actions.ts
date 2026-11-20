import { isNil } from 'lodash-es'

import {
  blankMask,
  type MaskColor,
  maskHasContent,
  type MaskSlot,
  nextMaskColor,
} from '@/core/tools/mask/masks'

import { loadSlotMask } from './mask-set-load'
import type { MaskHistoryState } from './use-mask-history'
import type { MaskSetData } from './use-mask-set-data'
import { useMaskSetStore } from './use-mask-set-store'

interface UseMaskSetActionsParams {
  data: MaskSetData
  history: MaskHistoryState
  hasContent: boolean
}

export interface MaskSetActions {
  onAdd: () => void
  onSelect: (id: MaskColor) => void
  onDelete: () => void
}

interface SavedSlotsParams {
  slots: MaskSlot[]
  activeId: MaskColor | null
  mask: Uint8Array | null
}

function savedSlots(params: SavedSlotsParams): MaskSlot[] {
  const { slots, activeId, mask } = params

  return slots.map((slot) => {
    if (slot.id !== activeId || isNil(mask)) {
      return slot
    }

    return { ...slot, mask, hasContent: maskHasContent(mask) }
  })
}

interface DeleteSlotParams {
  slots: MaskSlot[]
  activeId: MaskColor
  hasContent: boolean
  width: number
  height: number
}

interface DeleteSlotResult {
  slots: MaskSlot[]
  next: MaskSlot | null
}

function deleteSlot(params: DeleteSlotParams): DeleteSlotResult | null {
  const { slots, activeId, hasContent, width, height } = params

  if (slots.length === 1) {
    if (hasContent) {
      return null
    }

    const blank = blankMask(width, height)

    return {
      slots: slots.map((slot) => {
        return { ...slot, mask: blank }
      }),
      next: null,
    }
  }

  const remaining = slots.filter((slot) => {
    return slot.id !== activeId
  })

  return { slots: remaining, next: remaining[0] ?? null }
}

export function useMaskSetActions(params: UseMaskSetActionsParams): MaskSetActions {
  const { data, history, hasContent } = params
  const { state, setState, width, height, key } = data

  const activeId = useMaskSetStore((store) => {
    return store.activeId
  })

  const selectMask = useMaskSetStore((store) => {
    return store.select
  })

  const { load } = history

  const onSelect = (id: MaskColor) => {
    if (id === activeId) {
      return
    }

    const chosen = state.slots.find((slot) => {
      return slot.id === id
    })

    if (isNil(chosen)) {
      return
    }

    setState((current) => {
      return {
        ...current,
        slots: savedSlots({ slots: current.slots, activeId, mask: data.activeMask }),
      }
    })

    selectMask(id)

    if (!isNil(chosen.mask)) {
      load(chosen.mask)

      return
    }

    load(blankMask(width, height))

    if (!isNil(chosen.ref)) {
      void loadSlotMask({ slot: chosen, width, height, key, load, setState })
    }
  }

  const onAdd = () => {
    const color = nextMaskColor(state.slots)

    if (isNil(color)) {
      return
    }

    const blank = blankMask(width, height)

    setState((current) => {
      return {
        ...current,
        slots: [
          ...savedSlots({ slots: current.slots, activeId, mask: data.activeMask }),
          { id: color, mask: blank, ref: null, hasContent: false },
        ],
      }
    })

    selectMask(color)
    load(blank)
  }

  const onDelete = () => {
    if (isNil(activeId)) {
      return
    }

    const result = deleteSlot({ slots: state.slots, activeId, hasContent, width, height })

    if (isNil(result)) {
      return
    }

    setState((current) => {
      return { ...current, slots: result.slots }
    })

    selectMask(result.next?.id ?? null)
    load(result.next?.mask ?? blankMask(width, height))
  }

  return { onAdd, onSelect, onDelete }
}
