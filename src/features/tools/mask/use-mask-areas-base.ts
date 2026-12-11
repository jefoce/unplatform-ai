'use client'

import { type Dispatch, type SetStateAction, useEffect, useMemo, useRef, useState } from 'react'
import { isNil } from 'lodash-es'

import { blankMask } from '@/core/tools/mask/masks'
import { useMaskRegionsStore } from '@/features/shared/mask-regions-store'
import { toastError } from '@/lib/notify'

import { areasFromMasks, hasAreaContent, type MaskAreaItem, maskOfArea } from './mask-area-model'
import { loadMaskBytes } from './mask-raster'
import { saveMaskAreas } from './use-mask-areas-save'
import type { MaskHistorySize, MaskHistoryState } from './use-mask-history'
import type { MaskEditorTarget } from './use-mask-target'

interface UseMaskAreasBaseParams {
  target: MaskEditorTarget | null
  size: MaskHistorySize | null
  history: MaskHistoryState
}

export interface MaskAreasBase {
  areas: MaskAreaItem[]
  views: MaskAreaItem[]
  setAreas: Dispatch<SetStateAction<MaskAreaItem[]>>
  activeId: string | null
  setActiveId: (id: string | null) => void
  masks: Uint8Array[]
  hasContent: boolean
  isReady: boolean
  save: (signal?: AbortSignal) => Promise<void>
  width: number
  height: number
  history: MaskHistoryState
}

interface KeyOfParams {
  target: MaskEditorTarget | null
  width: number
  height: number
}

function keyOf(params: KeyOfParams): string {
  const { target, width, height } = params
  const refs = target?.maskRefs.join('|') ?? ''

  return `${target?.recordId ?? ''}:${target?.versionId ?? ''}:${refs}:${width}x${height}`
}

interface LoadAreasParams {
  key: string
  target: MaskEditorTarget | null
  width: number
  height: number
  setAreas: Dispatch<SetStateAction<MaskAreaItem[]>>
  setActiveId: Dispatch<SetStateAction<string | null>>
  setIsReady: Dispatch<SetStateAction<boolean>>
  load: (mask: Uint8Array) => void
}

function useLoadAreas(params: LoadAreasParams): void {
  const { key, target, width, height, setAreas, setActiveId, setIsReady, load } = params
  const loadedKey = useRef('')

  useEffect(() => {
    if (loadedKey.current === key || isNil(target) || width <= 0 || height <= 0) {
      return
    }

    loadedKey.current = key
    let didCancel = false

    Promise.all(
      target.maskRefs.map((src) => {
        return loadMaskBytes({ src, width, height })
      }),
    )
      .then((loaded) => {
        if (didCancel) {
          return
        }

        const next = areasFromMasks({
          masks: loaded,
          width,
          height,
          sourceAreas: target.maskAreas,
        })

        setAreas(next)
        setActiveId(next[0]?.id ?? null)
        setIsReady(true)
        load(next[0]?.mask ?? blankMask(width, height))
      })
      .catch(toastError)

    return () => {
      didCancel = true
    }
  }, [key, target, width, height, setAreas, setActiveId, setIsReady, load])
}

/**
 * Loads the area masks of the target, keeps the views and persists them.
 */
export function useMaskAreasBase(params: UseMaskAreasBaseParams): MaskAreasBase {
  const { target, size, history } = params
  const width = size?.width ?? 0
  const height = size?.height ?? 0
  const key = keyOf({ target, width, height })
  const [areas, setAreas] = useState<MaskAreaItem[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [isReady, setIsReady] = useState(false)
  const load = history.load

  useLoadAreas({ key, target, width, height, setAreas, setActiveId, setIsReady, load })

  const views = useMemo(() => {
    return areas.map((area) => {
      const stored = maskOfArea({ area, width, height })

      if (area.id === activeId) {
        return { ...area, mask: history.mask ?? stored }
      }

      return { ...area, mask: stored }
    })
  }, [areas, activeId, history.mask, width, height])

  const masks = useMemo(() => {
    return views.map((area) => {
      return area.mask ?? blankMask(width, height)
    })
  }, [views, width, height])

  const hasContent = useMemo(() => {
    return hasAreaContent({ areas: views, activeId, activeMask: history.mask })
  }, [views, activeId, history.mask])

  useEffect(() => {
    useMaskRegionsStore.getState().setRegions(
      views.map((area, index) => {
        const refIds: string[] = []

        if (!isNil(area.refId)) {
          refIds.push(area.refId)
        }

        return { index: index + 1, maskId: `mask-${index + 1}`, refIds }
      }),
    )
  }, [views])

  const save = async (signal?: AbortSignal) => {
    await saveMaskAreas({ target, masks, width, height }, signal)
  }

  return {
    areas,
    views,
    setAreas,
    activeId,
    setActiveId,
    masks,
    hasContent,
    isReady,
    save,
    width,
    height,
    history,
  }
}
