'use client'

import { useEffect, useSyncExternalStore } from 'react'
import { isNil } from 'lodash-es'
import { toast } from 'sonner'

import type { UploadItem } from '@/core/schemas/upload-item'
import type {
  MaskEditorRef,
  MaskModelSwitch,
  MaskRefsBridge,
} from '@/features/shared/mask-editor-request'
import { type MaskRefItem, useMaskRefsStore } from '@/features/shared/mask-refs-store'
import { mediaUrl } from '@/lib/api/media-urls'

import type { MaskEditorRequest } from './mask-editor-store'
import { maskRefLimitReason } from './mask-ref-reason'

interface AddMaskRefParams {
  item: UploadItem
}

interface UseMaskEditorRefsParams {
  request: MaskEditorRequest | null
}

export interface MaskEditorRefs {
  items: MaskRefItem[]
  max: number
  modelSwitch: MaskModelSwitch | null
  hasBridge: boolean
  add: (params: AddMaskRefParams) => MaskRefItem | null
  remove: (id: string) => void
  replace: (id: string, item: UploadItem) => MaskRefItem | null
  switchModel: () => void
}

function noop(): void {}

function noopSubscribe(): () => void {
  return noop
}

function noMax(): number {
  return 0
}

function noReason(): string | null {
  return null
}

function noSwitchLabel(): string {
  return ''
}

interface AddMaskRefItemParams {
  item: UploadItem
  bridge: MaskRefsBridge
  max: number
  modelSwitch: MaskModelSwitch | null
}

/**
 * Adds one reference to the open mask editor, refusing past the model limit.
 */
function addRefItem(params: AddMaskRefItemParams): MaskRefItem | null {
  const { item, bridge, max, modelSwitch } = params
  const state = useMaskRefsStore.getState()

  const existing = state.items.find((entry) => {
    return entry.id === item.id
  })

  if (!isNil(existing)) {
    return existing
  }

  const reason = maskRefLimitReason({ count: state.items.length, max, modelSwitch })

  if (!isNil(reason)) {
    toast(reason)

    return null
  }

  const next: MaskRefItem = {
    id: item.id,
    label: `Image ${String(state.items.length + 2)}`,
    src: mediaUrl(`uploads/${item.id}`),
    upload: item,
  }

  state.add(next)
  bridge.add(item)

  return next
}

function modelSwitchOf(reason: string | null, label: string): MaskModelSwitch | null {
  if (isNil(reason) || label === '') {
    return null
  }

  return { reason, label }
}

interface ReplaceMaskRefItemParams {
  id: string
  item: UploadItem
  bridge: MaskRefsBridge
}

/**
 * Swaps one reference in place, keeping its area assignment.
 */
function replaceRefItem(params: ReplaceMaskRefItemParams): MaskRefItem | null {
  const { id, item, bridge } = params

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

  bridge.remove(id)
  bridge.add(item)

  return next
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

  const bridge = request?.maskRefsBridge ?? null

  let subscribe: (listener: () => void) => () => void = noopSubscribe
  let getMax = noMax
  let getReason = noReason
  let getSwitchLabel = noSwitchLabel

  if (!isNil(bridge)) {
    subscribe = bridge.subscribe
    getMax = bridge.getMax
    getReason = bridge.getModelReason
    getSwitchLabel = bridge.getModelSwitchLabel
  }

  const max = useSyncExternalStore(subscribe, getMax)
  const reason = useSyncExternalStore(subscribe, getReason)
  const switchLabel = useSyncExternalStore(subscribe, getSwitchLabel)
  const modelSwitch = modelSwitchOf(reason, switchLabel)
  const hasBridge = !isNil(bridge)

  useEffect(() => {
    const refs = request?.refs

    if (isNil(refs)) {
      useMaskRefsStore.getState().setItems([])

      return
    }

    useMaskRefsStore.getState().setItems(seedItems(refs))
  }, [request])

  const handleAdd = (addParams: AddMaskRefParams): MaskRefItem | null => {
    if (isNil(bridge)) {
      return null
    }

    return addRefItem({ item: addParams.item, bridge, max, modelSwitch })
  }

  const handleRemove = (id: string): void => {
    useMaskRefsStore.getState().remove(id)
    bridge?.remove(id)
  }

  const handleReplace = (id: string, item: UploadItem): MaskRefItem | null => {
    if (isNil(bridge)) {
      return null
    }

    return replaceRefItem({ id, item, bridge })
  }

  const switchModel = (): void => {
    bridge?.onSwitchModel()
  }

  return {
    items,
    max,
    modelSwitch,
    hasBridge,
    add: handleAdd,
    remove: handleRemove,
    replace: handleReplace,
    switchModel,
  }
}
