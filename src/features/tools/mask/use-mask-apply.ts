'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'
import { useSWRConfig } from 'swr'

import { maskBounds, maskHasContent } from '@/core/tools/mask/masks'
import { requestMaskApply } from '@/features/shared/mask-apply-request'
import { editStackKey } from '@/lib/api/swr-keys'
import { refreshHistoryFeeds } from '@/lib/history-feed-refresh'
import { refreshImages } from '@/lib/image-feed-refresh'
import { toastError } from '@/lib/notify'

import { closeMaskEditor } from './mask-editor-store'
import { encodeMask } from './mask-encode'
import type { MaskAreasState } from './use-mask-areas'
import type { MaskEditorTarget } from './use-mask-target'

interface UseMaskApplyParams {
  target: MaskEditorTarget | null
  areas: MaskAreasState
  activeMask: Uint8Array | null
  save: () => Promise<void>
}

export interface MaskApplyState {
  isApplying: boolean
  canApply: boolean
  onApply: () => void
}

/**
 * Saves the mask set to its version, hands it to the prompt box MASK ref and closes.
 * Never starts a generation.
 */
export function useMaskApply(params: UseMaskApplyParams): MaskApplyState {
  const { target, areas, activeMask, save } = params
  const { mutate } = useSWRConfig()
  const [isApplying, setIsApplying] = useState(false)
  const { masks, hasContent } = areas

  const canApply =
    !isApplying &&
    masks.length > 0 &&
    (hasContent || maskHasContent(activeMask)) &&
    !isNil(target) &&
    target.width > 0 &&
    target.height > 0

  const handleApply = () => {
    if (!canApply) {
      return
    }

    setIsApplying(true)

    const recordId = target.recordId

    // An unpainted layer carries no area, number or prompt line.
    const kept = masks.flatMap((mask, index) => {
      if (!maskHasContent(mask)) {
        return []
      }

      return [{ area: areas.areas[index], mask }]
    })

    const keptMasks = kept.map((entry) => {
      return entry.mask
    })

    const rects = keptMasks.map((mask) => {
      return maskBounds({ mask, width: target.width, height: target.height })
    })

    const shapes = kept.map((entry) => {
      return entry.area?.shape ?? 'brush'
    })

    const regions = kept.map((entry, index) => {
      const refIds: string[] = []

      if (!isNil(entry.area?.refId)) {
        refIds.push(entry.area.refId)
      }

      return { index: index + 1, maskId: `mask-${String(index + 1)}`, refIds }
    })

    void save()
      .then(async () => {
        if (!isNil(recordId)) {
          await mutate(editStackKey(recordId))
          await Promise.all([refreshHistoryFeeds(), refreshImages()])
        }

        return Promise.all(
          keptMasks.map((mask) => {
            return encodeMask({ mask, width: target.width, height: target.height })
          }),
        )
      })
      .then((pngs) => {
        requestMaskApply({ masks: pngs, rects, shapes, regions })
        closeMaskEditor()
      })
      .catch((error: unknown) => {
        toastError(error)
      })
      .finally(() => {
        setIsApplying(false)
      })
  }

  return { isApplying, canApply, onApply: handleApply }
}
