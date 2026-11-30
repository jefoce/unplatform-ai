'use client'

import { useEffect } from 'react'
import { isNil } from 'lodash-es'
import { toast } from 'sonner'

import type { UploadItem } from '@/core/schemas/upload-item'
import type { MaskEditorRef } from '@/features/shared/mask-editor-request'
import { type MaskRefItem, useMaskRefsStore } from '@/features/shared/mask-refs-store'
import { mediaUrl } from '@/lib/api/media-urls'

import type { MaskEditorRequest } from './mask-editor-store'

interface AddMaskRefParams {
  item: UploadItem
}

interface UseMaskEditorRefsParams {
  request: MaskEditorRequest | null
}

export interface MaskEditorRefs {
  items: MaskRefItem[]
  max: number
  hasBridge: boolean
  add: (params: AddMaskRefParams) => MaskRefItem | null
  remove: (id: string) => void
  replace: (id: string, item: UploadItem) => MaskRefItem | null
}

function seedItems(refs: MaskEditorRef[]): MaskRefItem[] {
  return refs.map((ref) => {
    return { id: ref.id, label: ref.label, src: ref.src, upload: ref.upload }
  })
}

/**
 * Restores the references a cancelled editor started with, bridge included.
 */
export function restoreMaskEditorRefs(request: MaskEditorRequest | null): void {
  if (isNil(request?.refs)) {
    return
  }

  const originalIds = new Set(
    request.refs.map((ref) => {
      return ref.id
    }),
  )

  const current = useMaskRefsStore.getState().items

  const currentIds = new Set(
    current.map((item) => {
      return item.id
    }),
  )

  for (const item of current) {
    if (!originalIds.has(item.id)) {
      request.maskRefsBridge?.remove(item.id)
    }
  }

  for (const ref of request.refs) {
    if (!currentIds.has(ref.id)) {
      request.maskRefsBridge?.add(ref.upload)
    }
  }

  useMaskRefsStore.getState().setItems(seedItems(request.refs))
}

/**
 * References shown in the mask editor and dropped onto its areas.
 */
export function useMaskEditorRefs(params: UseMaskEditorRefsParams): MaskEditorRefs {
  const { request } = params

  const items = useMaskRefsStore((state) => {
    return state.items
  })

  const max = request?.maskRefsBridge?.max ?? 0
  const hasBridge = !isNil(request?.maskRefsBridge)

  useEffect(() => {
    const refs = request?.refs

    if (isNil(refs)) {
      useMaskRefsStore.getState().setItems([])

      return
    }

    useMaskRefsStore.getState().setItems(seedItems(refs))
  }, [request])

  const handleAdd = (addParams: AddMaskRefParams): MaskRefItem | null => {
    const { item } = addParams
    const state = useMaskRefsStore.getState()

    if (isNil(request?.maskRefsBridge)) {
      return null
    }

    const existing = state.items.find((entry) => {
      return entry.id === item.id
    })

    if (!isNil(existing)) {
      return existing
    }

    if (max <= 0 || state.items.length >= max) {
      toast(`This model takes up to ${String(max)} references.`)

      return null
    }

    const next: MaskRefItem = {
      id: item.id,
      label: `Image ${String(state.items.length + 2)}`,
      src: mediaUrl(`uploads/${item.id}`),
      upload: item,
    }

    state.add(next)
    request?.maskRefsBridge?.add(item)

    return next
  }

  const handleRemove = (id: string): void => {
    useMaskRefsStore.getState().remove(id)
    request?.maskRefsBridge?.remove(id)
  }

  const handleReplace = (id: string, item: UploadItem): MaskRefItem | null => {
    const current = useMaskRefsStore.getState().items.find((entry) => {
      return entry.id === id
    })

    if (isNil(current)) {
      return null
    }

    const next: MaskRefItem = {
      ...current,
      id: item.id,
      src: mediaUrl(`uploads/${item.id}`),
      upload: item,
    }

    useMaskRefsStore.setState((state) => {
      return {
        items: state.items.map((entry) => {
          if (entry.id === id) {
            return next
          }

          return entry
        }),
      }
    })

    request?.maskRefsBridge?.remove(id)
    request?.maskRefsBridge?.add(item)

    return next
  }

  return { items, max, hasBridge, add: handleAdd, remove: handleRemove, replace: handleReplace }
}
