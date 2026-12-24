'use client'

import { isEmpty, isNil, omit } from 'lodash-es'
import { create } from 'zustand'

import type { UploadsById } from '@/core/api/uploads'
import type { RecordKind } from '@/core/feed/grid-item'
import type { OutputIdentity } from '@/core/media/attached-output'
import { type KindExtensions } from '@/core/media/media-kinds'
import { MEDIA_KINDS, type MediaKind } from '@/core/media/media-types'
import type { PresetReferenceLimits } from '@/core/presets/common/reference-limits'
import type { UploadItem } from '@/core/schemas/upload-item'

export type PickerCandidate = Pick<UploadItem, 'id' | 'kind'>

export type PickerGenerationMode = 'none' | 'image' | 'video' | 'both'

/**
 * One saved generation output a picker tab can offer.
 */
export interface PickerOutputCandidate {
  recordId: string
  outputId: string | null
  recordKind: RecordKind
  favorite: boolean

  /** Version the user chose on the tile. */
  versionId?: string

  /** Version the card shows without a choice. */
  coverVersionId?: string
}

/**
 * False keeps the picker open. A promise keeps it open until it settles.
 */
export type PickResult = void | boolean | Promise<boolean>

/**
 * Live view of what is attached, so a tile never keeps a selection of its own.
 * `useIds` is a hook that renders the tile again when the attached ids change.
 */
interface PickerOutputSelection {
  useIds: () => string[]
  attachedId: (item: PickerOutputCandidate) => string | null
}

/**
 * Callbacks a caller supplies to make generation tabs selectable.
 */
export interface PickerOutputMode {
  canAdd?: (item: PickerOutputCandidate) => string | null
  selection?: PickerOutputSelection
  onToggle?: (item: PickerOutputCandidate) => void | Promise<void>
  onPick?: (item: PickerOutputCandidate) => PickResult
}

export interface PickerToggleMode {
  kind: 'toggle'
  useSelectedIds: () => string[]
  getSelectedIds: () => string[]
  useUploadsById: () => UploadsById
  canAdd: (item: PickerCandidate) => string | null
  onToggle: (item: UploadItem) => void
  onAdd: (item: UploadItem) => void

  /**
   * Masks keep the tiles clean, so their selection has no order badges.
   */
  showSelectionNumbers?: boolean
}

export interface PickerPickMode {
  kind: 'pick'
  onPick: (item: UploadItem) => PickResult
}

export type PickerMode = PickerToggleMode | PickerPickMode

export interface PickerRequest {
  id: number

  /**
   * Control that opened the picker. A different opener replaces the request.
   */
  openerKey: string
  kinds: MediaKind[]
  extensions?: KindExtensions
  mode: PickerMode

  /**
   * True when only one file may be uploaded and picked.
   */
  single?: boolean

  /**
   * Which generation tabs to show. Derived from kinds when omitted.
   */
  generations?: PickerGenerationMode
  output?: PickerOutputMode

  /** Region that keeps the picker open, not the clicked control. */
  anchor: HTMLElement | null

  /** Dock side on wide screens. Defaults to the right of the anchor. */
  placement?: 'right' | 'top'

  /** Panel width: `anchor` matches the opener, `default` keeps the video size. */
  width?: 'anchor' | 'default'
}

/**
 * Generation tabs to show, defaulting from the requested media kinds.
 */
export function pickerGenerations(
  request: Pick<PickerRequest, 'generations' | 'kinds'>,
): PickerGenerationMode {
  if (!isNil(request.generations)) {
    return request.generations
  }

  const isImageWanted = request.kinds.includes('image')
  const isVideoWanted = request.kinds.includes('video')
  const isAudioWanted = request.kinds.includes('audio')

  if (isVideoWanted && !isImageWanted && !isAudioWanted) {
    return 'video'
  }

  if (isVideoWanted || isAudioWanted) {
    return 'both'
  }

  return 'image'
}

/**
 * Picker extensions from preset reference formats, ignoring kinds without a list.
 */
export function extensionsFromLimits(
  limits: PresetReferenceLimits | undefined,
): KindExtensions | undefined {
  const entries = MEDIA_KINDS.flatMap((kind) => {
    const formats = limits?.[kind]?.formats

    if (isNil(formats) || isEmpty(formats)) {
      return []
    }

    return [[kind, formats] as const]
  })

  if (isEmpty(entries)) {
    return undefined
  }

  return Object.fromEntries(entries)
}

interface PickerInput extends Omit<PickerRequest, 'id' | 'anchor'> {
  anchor?: HTMLElement | null
}

interface MediaPickerState {
  request: PickerRequest | null
  versionIds: Record<string, string>
  open: (request: PickerInput) => void
  close: () => void
  setRecordVersion: (recordId: string, versionId: string | null) => void
}

/**
 * Source identity of the version a tile shows.
 */
export function outputIdentity(item: PickerOutputCandidate): OutputIdentity {
  return {
    recordId: item.recordId,
    outputId: item.outputId,
    versionId: item.versionId ?? item.coverVersionId ?? null,
  }
}

/**
 * Stable key for one version of one generation output across picker tabs.
 */
export function outputKey(item: PickerOutputCandidate): string {
  const { recordId, outputId, versionId } = outputIdentity(item)

  return [item.recordKind, recordId, outputId ?? '', versionId ?? ''].join(':')
}

let nextId = 0

export const useMediaPickerStore = create<MediaPickerState>((set, get) => {
  return {
    request: null,
    versionIds: {},
    open: (request) => {
      const current = get().request

      // Same opener keeps its request. A different one replaces it.
      if (!isNil(current) && current.openerKey === request.openerKey) {
        return
      }

      set({
        request: { ...request, anchor: request.anchor ?? null, id: (nextId += 1) },
        versionIds: {},
      })
    },
    close: () => {
      set({ request: null, versionIds: {} })
    },
    setRecordVersion: (recordId, versionId) => {
      set((state) => {
        if (isNil(versionId)) {
          return { versionIds: omit(state.versionIds, recordId) }
        }

        return { versionIds: { ...state.versionIds, [recordId]: versionId } }
      })
    },
  }
})

/**
 * Opens the shared picker, keeping the request when the same opener is already open.
 */
export function openMediaPicker(request: PickerInput): void {
  useMediaPickerStore.getState().open(request)
}

/**
 * Closes the picker without picking.
 */
export function closeMediaPicker(): void {
  useMediaPickerStore.getState().close()
}
