'use client'

import { useMemo } from 'react'
import { isNil } from 'lodash-es'

import {
  type MaskColor,
  maskHasContent,
  type MaskSlot,
  nextMaskColor,
} from '@/core/tools/mask/masks'

import type { MaskHistorySize, MaskHistoryState } from './use-mask-history'
import { useMaskSetActions } from './use-mask-set-actions'
import { useMaskSetAutoSave } from './use-mask-set-auto-save'
import { useMaskSetData } from './use-mask-set-data'
import { useMaskSetStore } from './use-mask-set-store'
import type { MaskEditorTarget } from './use-mask-target'

interface UseMaskSetParams {
  target: MaskEditorTarget | null
  size: MaskHistorySize | null
  history: MaskHistoryState
}

export interface MaskSetState {
  slots: MaskSlot[]
  activeId: MaskColor | null
  masks: Uint8Array[]
  hasContent: boolean
  canAdd: boolean
  canDelete: boolean
  save: () => Promise<void>
  onAdd: () => void
  onSelect: (id: MaskColor) => void
  onDelete: () => void
}

export function useMaskSet(params: UseMaskSetParams): MaskSetState {
  const { target, size, history } = params
  const data = useMaskSetData({ target, size, history })

  const activeId = useMaskSetStore((state) => {
    return state.activeId
  })

  const hasActiveContent = maskHasContent(data.activeMask)

  const slotState = useMemo(() => {
    return {
      revision: history.revision,
      slots: data.state.slots.map((slot) => {
        if (slot.id !== activeId || isNil(data.activeMask)) {
          return slot
        }

        return { ...slot, mask: data.activeMask, hasContent: hasActiveContent }
      }),
    }
  }, [data.state.slots, data.activeMask, activeId, hasActiveContent, history.revision])

  const slots = slotState.slots

  const save = useMaskSetAutoSave({ data, slots })
  const actions = useMaskSetActions({ data, history, hasContent: hasActiveContent })

  const masks = slots
    .map((slot) => {
      return slot.mask
    })
    .filter((mask): mask is Uint8Array => {
      return !isNil(mask)
    })

  return {
    slots,
    activeId,
    masks,
    hasContent: slots.some((slot) => {
      return slot.hasContent
    }),
    canAdd: !isNil(nextMaskColor(slots)),
    canDelete: !hasActiveContent || slots.length > 1,
    save,
    ...actions,
  }
}
