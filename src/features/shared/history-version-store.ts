'use client'

import { isNil } from 'lodash-es'
import { create } from 'zustand'

import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'
import { type HistoryItem, recordCoverVersion } from '@/lib/feed/output-items'

export interface ViewedVersion {
  recordId: string
  versionId: string
}

interface ToolsRunRequest {
  recordId: string
  versionId: string | null
}

const TOOLS_RUN_WINDOW_MS = 5000

interface HistoryVersionState {
  viewed: ViewedVersion | null
  hovered: ViewedVersion | null
  toolsRun: ToolsRunRequest | null
  toolsRunDeadline: number | null
  openVersion: (viewed: ViewedVersion) => void
  previewVersion: (hovered: ViewedVersion | null) => void
  requestToolsRun: (recordId: string, versionId: string | null) => void
  startToolsRunWindow: () => void
  takeToolsRun: (recordId?: string) => ToolsRunRequest | null
  clear: () => void
}

/**
 * Version shown in the history viewer stage.
 * Not persisted.
 */
export const useHistoryVersionStore = create<HistoryVersionState>((set, get) => {
  return {
    viewed: null,
    hovered: null,
    toolsRun: null,
    toolsRunDeadline: null,
    openVersion: (viewed) => {
      set({ viewed, hovered: null })
    },
    previewVersion: (hovered) => {
      set({ hovered })
    },
    requestToolsRun: (recordId, versionId) => {
      set({ toolsRun: { recordId, versionId }, toolsRunDeadline: null })
    },
    startToolsRunWindow: () => {
      if (isNil(get().toolsRun)) {
        return
      }

      set({ toolsRunDeadline: Date.now() + TOOLS_RUN_WINDOW_MS })
    },
    takeToolsRun: (recordId) => {
      const { toolsRun, toolsRunDeadline } = get()

      if (isNil(toolsRun)) {
        return null
      }

      if (!isNil(recordId) && toolsRun.recordId !== recordId) {
        return null
      }

      set({ toolsRun: null, toolsRunDeadline: null })

      if (!isNil(toolsRunDeadline) && Date.now() > toolsRunDeadline) {
        return null
      }

      return toolsRun
    },
    clear: () => {
      set({ viewed: null, hovered: null, toolsRun: null, toolsRunDeadline: null })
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
export function stageVersionIdOf(item: HistoryItem): string | null {
  const { viewed } = useHistoryVersionStore.getState()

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
