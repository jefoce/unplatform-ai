'use client'

import type { UploadsById } from '@/core/api/uploads'
import type { UploadItem } from '@/core/schemas/upload-item'
import {
  type PickerCandidate,
  type PickerOutputCandidate,
  type PickerRequest,
} from '@/features/media-picker/picker/store'
import { refsUploadsById, useMaskRefsStore } from '@/features/shared/mask-refs-store'

interface MaskPickerCallbacks {
  canAdd: (item: PickerCandidate) => string | null
  onToggle: (item: UploadItem) => void
  canAddOutput: (item: PickerOutputCandidate) => string | null
  attachedId: (item: PickerOutputCandidate) => string | null
  onToggleOutput: (item: PickerOutputCandidate) => Promise<void>
}

function useSelectedIds(): string[] {
  const items = useMaskRefsStore((state) => {
    return state.items
  })

  return items.map((item) => {
    return item.id
  })
}

function useUploadsById(): UploadsById {
  const items = useMaskRefsStore((state) => {
    return state.items
  })

  return refsUploadsById(items)
}

function getSelectedIds(): string[] {
  return useMaskRefsStore.getState().items.map((item) => {
    return item.id
  })
}

/**
 * Embedded image picker request for the mask editor.
 */
export function maskPickerRequest(callbacks: MaskPickerCallbacks): PickerRequest {
  return {
    id: 0,
    openerKey: 'mask:editor',
    kinds: ['image'],
    anchor: null,
    mode: {
      kind: 'toggle',
      useSelectedIds,
      getSelectedIds,
      useUploadsById,
      canAdd: callbacks.canAdd,
      onToggle: callbacks.onToggle,
      onAdd: callbacks.onToggle,
      showSelectionNumbers: false,
    },
    output: {
      canAdd: callbacks.canAddOutput,
      selection: { useIds: useSelectedIds, attachedId: callbacks.attachedId },
      onToggle: callbacks.onToggleOutput,
    },
  }
}
