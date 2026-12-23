import type { StoreApi } from 'zustand'

import type { UploadsById } from '@/core/api/uploads'
import type { MaskDoc } from '@/core/mask/areas'
import type { MaskBlending } from '@/core/mask/blending'
import type { StoredImageMaskMode } from '@/core/schemas/image-record'
import type { UploadItem } from '@/core/schemas/upload-item'

import type { ApplyMaskSetParams } from './mask-set'

export interface MaskActions {
  setMaskPrimary: (item: UploadItem, sourceRecordId?: string) => void
  retargetMaskPrimary: (item: UploadItem, sourceRecordId?: string) => void
  restoreMask: (params: RestoreMaskParams) => void
  detachMask: () => void
  clearMask: () => void
  addMaskRefs: (items: UploadItem[]) => void
  removeMaskRef: (id: string) => void
  moveMaskRefs: (order: string[]) => void
  dropMissingReferences: (ids: string[]) => void
  setMasks: (params: ApplyMaskSetParams) => void
  setMaskBlending: (blending: MaskBlending) => void
}

export interface RestoreMaskParams {
  doc: MaskDoc
  primaryImageId: string
  sourceRecordId: string | null
  prompt: string
  masks: string[]
  uploads: UploadItem[]
  maskMode?: StoredImageMaskMode
}

export interface MaskState extends MaskActions {
  presetId: string
  prompt: string
  references: string[]
  maskPrimaryImageId: string | null
  maskSourceRecordId?: string | null
  maskDoc: MaskDoc | null
  maskMode?: StoredImageMaskMode
  masks: string[]
  maskSavedPrompt: string | null
  uploadsById: UploadsById
}

export type MaskSetState = StoreApi<MaskState>['setState']

export type MaskGetState = StoreApi<MaskState>['getState']
