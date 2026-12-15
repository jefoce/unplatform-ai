import { isNil } from 'lodash-es'

import { useMaskRefsStore } from '@/features/shared/mask-refs-store'
import { confirmAction } from '@/ui/confirm'

import type { MaskAreaItem } from './mask-area-model'
import type { MaskAreasState } from './use-mask-areas'
import type { MaskEditorRefs } from './use-mask-editor-refs'

interface DeleteMaskLayerParams {
  areas: MaskAreaItem[]
  refUsage: Record<string, number>
  refs: MaskEditorRefs
  id: string
  onDeleteArea: (id: string) => void
}

/**
 * Asks first, then deletes a layer and drops its reference when no other layer uses it.
 */
export async function deleteMaskLayer(params: DeleteMaskLayerParams): Promise<void> {
  const { areas, refUsage, refs, id, onDeleteArea } = params

  const index = areas.findIndex((entry) => {
    return entry.id === id
  })

  const area = areas[index]

  if (isNil(area)) {
    return
  }

  const isConfirmed = await confirmAction({
    title: 'Delete layer?',
    message: `Delete layer ${String(index + 1)} and its mask? This cannot be undone.`,
    confirmLabel: 'Delete',
    cancelLabel: 'Cancel',
    tone: 'danger',
  })

  if (!isConfirmed) {
    return
  }

  onDeleteArea(id)

  if (isNil(area.refId)) {
    return
  }

  if ((refUsage[area.refId] ?? 0) <= 1) {
    refs.remove(area.refId)
  }
}

interface DeleteAreaByIdParams {
  areas: MaskAreasState
  id: string
}

/**
 * Deletes an area at once and drops its ref when no other area uses it.
 */
export function deleteAreaById(params: DeleteAreaByIdParams): void {
  const { areas, id } = params

  const area = areas.areas.find((entry) => {
    return entry.id === id
  })

  areas.onDeleteArea(id)

  if (!isNil(area?.refId) && (areas.refUsage[area.refId] ?? 0) <= 1) {
    useMaskRefsStore.getState().remove(area.refId)
  }
}
