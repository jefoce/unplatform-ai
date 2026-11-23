'use client'

import { useEffect } from 'react'
import { isNil } from 'lodash-es'
import { toast } from 'sonner'

import { regionForRef } from '@/core/mask/regions'
import type { UploadItem } from '@/core/schemas/upload-item'
import type { MaskEditorRef } from '@/features/shared/mask-editor-request'
import { type MaskRefItem, useMaskRefsStore } from '@/features/shared/mask-refs-store'
import { syncMaskRegionCount, useMaskRegionsStore } from '@/features/shared/mask-regions-store'
import { mediaUrl } from '@/lib/api/media-urls'

import type { MaskEditorRequest } from './mask-editor-store'

interface AddMaskRefParams {
  item: UploadItem
  regionIndex: number
}

interface UseMaskEditorRefsParams {
  request: MaskEditorRequest | null
  slotCount: number
}

export interface MaskEditorRefs {
  items: MaskRefItem[]
  max: number
  add: (params: AddMaskRefParams) => void
  remove: (id: string) => void
}

function seedItems(refs: MaskEditorRef[]): MaskRefItem[] {
  return refs.map((ref) => {
    return { id: ref.id, label: ref.label, src: ref.src, upload: ref.upload }
  })
}

/**
 * References shown in the mask editor and linked to their active area.
 */
export function useMaskEditorRefs(params: UseMaskEditorRefsParams): MaskEditorRefs {
  const { request, slotCount } = params

  const items = useMaskRefsStore((state) => {
    return state.items
  })

  const max = request?.maskRefsBridge?.max ?? 0

  useEffect(() => {
    const refs = request?.refs

    if (isNil(refs)) {
      useMaskRefsStore.getState().setItems([])

      return
    }

    useMaskRefsStore.getState().setItems(seedItems(refs))
  }, [request])

  const handleAdd = (addParams: AddMaskRefParams): void => {
    const { item, regionIndex } = addParams
    const state = useMaskRefsStore.getState()

    const isTracked = state.items.some((entry) => {
      return entry.id === item.id
    })

    if (!isTracked) {
      if (max <= 0 || state.items.length >= max) {
        toast(`This model takes up to ${String(max)} references.`)

        return
      }

      state.add({
        id: item.id,
        label: `Image ${String(state.items.length + 2)}`,
        src: mediaUrl(`uploads/${item.id}`),
        upload: item,
      })

      request?.maskRefsBridge?.add(item)
    }

    syncMaskRegionCount(slotCount)
    useMaskRegionsStore.getState().link(regionIndex, item.id)
  }

  const handleRemove = (id: string): void => {
    const region = regionForRef(useMaskRegionsStore.getState().regions, id)

    if (!isNil(region)) {
      useMaskRegionsStore.getState().unlink(region.index, id)
    }

    useMaskRefsStore.getState().remove(id)
    request?.maskRefsBridge?.remove(id)
  }

  return { items, max, add: handleAdd, remove: handleRemove }
}
