'use client'

import { create } from 'zustand'

import type { UploadsById } from '@/core/api/uploads'
import type { MaskArea } from '@/core/mask/areas'
import type { PixelSize } from '@/core/media/geometry'
import type { UploadItem } from '@/core/schemas/upload-item'

export interface MaskEditorRef {
  id: string
  label: string
  src: string
  upload: UploadItem
}

export interface MaskModelSwitch {
  reason: string
  label: string
}

export interface MaskRefsBridge {
  getMax: () => number
  getModelReason: () => string | null
  getModelSwitchLabel: () => string
  onSwitchModel: () => void
  resolveForRecord: (recordPresetId: string) => string | null
  getRecordOpenReason: (recordPresetId: string) => string
  subscribe: (listener: () => void) => () => void
  getIds: () => string[]
  getUploads: () => UploadsById
  add: (item: UploadItem) => void
  remove: (id: string) => void
}

let bridgeProvider: (() => MaskRefsBridge) | null = null

/**
 * Lets the image generator register its live bridge for callers in tools,
 * which may not import the image generator.
 */
export function registerMaskRefsBridgeProvider(provider: () => MaskRefsBridge): void {
  bridgeProvider = provider
}

/**
 * The registered bridge, null until the image generator module has loaded.
 */
export function providedMaskRefsBridge(): MaskRefsBridge | null {
  return bridgeProvider?.() ?? null
}

export interface MaskEditorOpenRequest {
  uploadId: string
  src: string
  size: PixelSize
  hasAlpha: boolean
  maskRefs?: string[]
  maskAreas?: MaskArea[]
  refs?: MaskEditorRef[]
  maskRefsBridge?: MaskRefsBridge
  presetId?: string
}

interface MaskEditorRequestStore {
  request: MaskEditorOpenRequest | null
  open: (request: MaskEditorOpenRequest) => void
  clear: () => void
}

/**
 * Carries a mask card open from the image generator to the editor.
 */
export const useMaskEditorRequestStore = create<MaskEditorRequestStore>((set) => {
  return {
    request: null,
    open: (request) => {
      set({ request })
    },
    clear: () => {
      set({ request: null })
    },
  }
})

/**
 * Queues one upload for the mask editor.
 */
export function requestMaskEditor(request: MaskEditorOpenRequest): void {
  useMaskEditorRequestStore.getState().open(request)
}

/**
 * Drops a request once the editor has consumed it.
 */
export function clearMaskEditorRequest(): void {
  useMaskEditorRequestStore.getState().clear()
}
