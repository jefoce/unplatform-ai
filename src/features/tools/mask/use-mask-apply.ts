'use client'

import { useEffect, useRef, useState } from 'react'
import { isEmpty, isNil } from 'lodash-es'
import { useSWRConfig } from 'swr'

import type { MaskAreaRect, MaskAreaShape } from '@/core/mask/areas'
import { normalizeAreaPrompt } from '@/core/mask/prompt'
import type { MaskRegion } from '@/core/mask/regions'
import { maskBounds, maskHasContent } from '@/core/tools/mask/masks'
import { requestMaskApply } from '@/features/shared/mask-apply-request'
import { useMaskRefsStore } from '@/features/shared/mask-refs-store'
import { editStackKey } from '@/lib/api/swr-keys'
import { refreshHistoryFeeds } from '@/lib/history-feed-refresh'
import { refreshImages } from '@/lib/image-feed-refresh'
import { toastError } from '@/lib/notify'

import type { MaskAreaItem } from './mask-area-model'
import { closeMaskEditor } from './mask-editor-store'
import { encodeMask } from './mask-encode'
import type { MaskAreasState } from './use-mask-areas'
import type { MaskEditorTarget } from './use-mask-target'

interface UseMaskApplyParams {
  target: MaskEditorTarget | null
  areas: MaskAreasState
  activeMask: Uint8Array | null
  save: (signal?: AbortSignal) => Promise<void>
}

export interface MaskApplyState {
  isApplying: boolean
  canApply: boolean
  onApply: () => void
  onCancelApply: () => void
}

interface ApplyParts {
  keptMasks: Uint8Array[]
  rects: (MaskAreaRect | null)[]
  shapes: MaskAreaShape[]
  prompts: (string | undefined)[]
  regions: MaskRegion[]
}

interface ApplyPartsParams {
  masks: Uint8Array[]
  areas: MaskAreaItem[]
  width: number
  height: number
}

/**
 * Splits the painted layers into the masks, bounds, shapes and prompt regions.
 */
function applyPartsOf(params: ApplyPartsParams): ApplyParts {
  const { masks, areas, width, height } = params

  // An unpainted layer carries no area, number or prompt line.
  const kept = masks.flatMap((mask, index) => {
    if (!maskHasContent(mask)) {
      return []
    }

    return [{ area: areas[index], mask }]
  })

  const keptMasks = kept.map((entry) => {
    return entry.mask
  })

  return {
    keptMasks,
    rects: keptMasks.map((mask) => {
      return maskBounds({ mask, width, height })
    }),
    shapes: kept.map((entry) => {
      return entry.area?.shape ?? 'brush'
    }),
    prompts: kept.map((entry) => {
      const prompt = entry.area?.prompt

      // An untouched area keeps whatever body the prompt line already holds.
      if (isNil(prompt)) {
        return
      }

      return normalizeAreaPrompt({
        prompt,
        refId: entry.area?.refId ?? null,
      })
    }),
    regions: kept.map((entry, index) => {
      const refIds: string[] = []

      if (!isNil(entry.area?.refId)) {
        refIds.push(entry.area.refId)
      }

      return { index: index + 1, maskId: `mask-${String(index + 1)}`, refIds }
    }),
  }
}

/**
 * Saves the mask set to its version, hands it to the prompt box MASK ref and closes.
 * Never starts a generation.
 */
export function useMaskApply(params: UseMaskApplyParams): MaskApplyState {
  const { target, areas, activeMask, save } = params
  const { mutate } = useSWRConfig()
  const [isApplying, setIsApplying] = useState(false)
  const applyControllerRef = useRef<AbortController | null>(null)
  const { masks, hasContent } = areas

  useEffect(() => {
    return () => {
      applyControllerRef.current?.abort()
    }
  }, [])

  const canApply =
    !isApplying &&
    !isEmpty(masks) &&
    (hasContent || maskHasContent(activeMask)) &&
    !isNil(target) &&
    target.width > 0 &&
    target.height > 0

  const handleApply = () => {
    if (!canApply) {
      return
    }

    setIsApplying(true)

    const controller = new AbortController()

    applyControllerRef.current = controller

    const recordId = target.recordId

    const { keptMasks, rects, shapes, prompts, regions } = applyPartsOf({
      masks,
      areas: areas.areas,
      width: target.width,
      height: target.height,
    })

    const refs = useMaskRefsStore.getState().items.map((item) => {
      return { id: item.id, label: item.label, src: item.src, upload: item.upload }
    })

    void save(controller.signal)
      .then(async () => {
        if (controller.signal.aborted) {
          return null
        }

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
        if (isNil(pngs)) {
          return
        }

        requestMaskApply({ masks: pngs, rects, shapes, prompts, regions, refs })
        closeMaskEditor()
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          toastError(error)
        }
      })
      .finally(() => {
        if (applyControllerRef.current === controller) {
          applyControllerRef.current = null
        }

        setIsApplying(false)
      })
  }

  const handleCancelApply = () => {
    applyControllerRef.current?.abort()
  }

  return { isApplying, canApply, onApply: handleApply, onCancelApply: handleCancelApply }
}
