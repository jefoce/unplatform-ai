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
  versionsByRecord: Record<string, readonly EditVersion[]>
  openVersion: (viewed: ViewedVersion) => void
  previewVersion: (hovered: ViewedVersion | null) => void
  rememberVersions: (recordId: string, versions: readonly EditVersion[]) => void
  clear: () => void
}

/**
 * Version shown in the history viewer stage, plus the last loaded stacks.
 * Not persisted.
 */
export const useHistoryVersionStore = create<HistoryVersionState>((set) => {
  return {
    viewed: null,
    hovered: null,
    versionsByRecord: {},
    openVersion: (viewed) => {
      set({ viewed, hovered: null })
    },
    previewVersion: (hovered) => {
      set({ hovered })
    },
    rememberVersions: (recordId, versions) => {
      set((state) => {
        return { versionsByRecord: { ...state.versionsByRecord, [recordId]: versions } }
      })
    },
    clear: () => {
      set({ viewed: null, hovered: null, versionsByRecord: {} })
    },
  }
})

/**
 * Keeps the last loaded stack so a reference can resolve a run id without SWR.
 */
export function rememberEditVersions(recordId: string, versions: readonly EditVersion[]): void {
  useHistoryVersionStore.getState().rememberVersions(recordId, versions)
}

/**
 * Last loaded versions for one record, null before a stack loads.
 */
export function rememberedEditVersions(recordId: string): readonly EditVersion[] | null {
  return useHistoryVersionStore.getState().versionsByRecord[recordId] ?? null
}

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
 * With a known stack, a viewed run id maps to the version it wrote, else the cover, then the original.
 * Without an explicit stack, the remembered one resolves a run id before the panel loads.
 */
export function stageVersionIdOf(params: StageVersionParams): string | null {
  const { item } = params
  const viewed = params.viewed ?? useHistoryVersionStore.getState().viewed
  const viewedId = viewedVersionIdOf(item.recordId, viewed)

  const versions =
    params.versions ?? useHistoryVersionStore.getState().versionsByRecord[item.recordId]

  if (isNil(versions)) {
    return viewedId ?? recordCoverVersion(item)
  }

  const versionFor = (id: string): EditVersion | undefined => {
    return (
      versions.find((version) => {
        return version.id === id
      }) ??
      versions.find((version) => {
        return version.toolId === id
      })
    )
  }

  const viewedVersion = versionFor(viewedId ?? '')
  const coverId = recordCoverVersion(item)

  const coverVersion = versions.find((version) => {
    return version.id === coverId
  })

  if (!isNil(viewedVersion)) {
    return viewedVersion.id
  }

  if (!isNil(coverVersion)) {
    return coverVersion.id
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
  const versions = useHistoryVersionStore.getState().versionsByRecord[item.recordId]
  const versionId = stageVersionIdOf({ item, versions })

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
