'use client'

import { isNil } from 'lodash-es'
import { create } from 'zustand'

import { rootVersion } from '@/core/edits/version-tree'
import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'
import { type HistoryItem, recordCoverVersion } from '@/lib/feed/output-items'

export interface ViewedVersion {
  recordId: string
  versionId: string
}

/**
 * Highlighted version row, or the selected run row while its run is active.
 */
export interface CurrentIds {
  currentVersionId: string | null
  currentRunId: string | null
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

interface StageVersionParams {
  item: HistoryItem
  viewed?: ViewedVersion | null
  versions?: readonly EditVersion[]
}

/**
 * Version a tool runs on: the viewed one when it belongs to the item, else the cover.
 * With `versions`, a viewed id that is gone falls back to the cover, then the original.
 */
export function stageVersionIdOf(params: StageVersionParams): string | null {
  const { item, versions } = params
  const viewed = params.viewed ?? useHistoryVersionStore.getState().viewed
  const viewedId = viewedVersionIdOf(item.recordId, viewed)

  if (isNil(versions)) {
    return viewedId ?? recordCoverVersion(item)
  }

  const hasVersion = (id: string): boolean => {
    return versions.some((version) => {
      return version.id === id
    })
  }

  if (!isNil(viewedId) && hasVersion(viewedId)) {
    return viewedId
  }

  const coverId = recordCoverVersion(item)

  if (!isNil(coverId) && hasVersion(coverId)) {
    return coverId
  }

  return rootVersion(versions)?.id ?? null
}

export interface ReferenceSource {
  recordId: string
  versionId?: string
}

/**
 * Record and version a reference should use.
 * The viewed version wins, else the cover, else the saved output.
 */
export function referenceSourceFor(item: HistoryItem): ReferenceSource {
  const versionId = stageVersionIdOf({ item })

  if (isNil(versionId)) {
    return { recordId: item.recordId }
  }

  return { recordId: item.recordId, versionId }
}

/**
 * The viewed version when it belongs to the stack and is complete.
 * A selected run id resolves to the version the run wrote, so it stays selected.
 */
export function viewedVersionOf(
  stack: EditStack | null,
  viewed: ViewedVersion | null,
): EditVersion | null {
  if (isNil(stack) || isNil(viewed) || viewed.recordId !== stack.recordId) {
    return null
  }

  const version =
    stack.versions.find((entry) => {
      return entry.id === viewed.versionId
    }) ??
    stack.versions.find((entry) => {
      return entry.toolId === viewed.versionId
    })

  if (isNil(version) || version.status !== 'completed') {
    return null
  }

  return version
}
