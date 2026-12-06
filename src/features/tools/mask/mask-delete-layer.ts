import { isNil } from 'lodash-es'

import { confirmAction } from '@/ui/confirm'

import type { MaskAreaItem } from './mask-area-model'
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
