'use client'

import { isNil } from 'lodash-es'
import { create } from 'zustand'

import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'
import { type HistoryItem, recordCoverVersion } from '@/lib/feed/output-items'

export interface ViewedVersion {
  recordId: string
  versionId: string
}

interface HistoryVersionState {
  viewed: ViewedVersion | null
  hovered: ViewedVersion | null
  openVersion: (viewed: ViewedVersion) => void
  previewVersion: (hovered: ViewedVersion | null) => void
  clear: () => void
}

/**
 * Version shown in the history viewer stage.
 * Not persisted.
 */
export const useHistoryVersionStore = create<HistoryVersionState>((set) => {
  return {
    viewed: null,
    hovered: null,
    openVersion: (viewed) => {
      set({ viewed, hovered: null })
    },
    previewVersion: (hovered) => {
      set({ hovered })
    },
    clear: () => {
      set({ viewed: null, hovered: null })
    },
  }
})

/**
 * Version open in the stage for one record, null when another record is viewed.
 */
export function viewedVersionIdOf(recordId: string, viewed: ViewedVersion | null): string | null {
  if (isNil(viewed) || viewed.recordId !== recordId) {
    return null
  }

  return viewed.versionId
}

/**
 * Version a tool runs on: the viewed one when it belongs to the item, else the cover.
 */
export function stageVersionIdOf(
  item: HistoryItem,
  viewed: ViewedVersion | null = useHistoryVersionStore.getState().viewed,
): string | null {
  return viewedVersionIdOf(item.recordId, viewed) ?? recordCoverVersion(item)
}

/**
 * The viewed version when it belongs to the stack and is complete.
 */
export function viewedVersionOf(
  stack: EditStack | null,
  viewed: ViewedVersion | null,
): EditVersion | null {
  if (isNil(stack) || isNil(viewed) || viewed.recordId !== stack.recordId) {
    return null
  }

  const version = stack.versions.find((entry) => {
    return entry.id === viewed.versionId
  })

  if (isNil(version) || version.status !== 'completed') {
    return null
  }

  return version
}
