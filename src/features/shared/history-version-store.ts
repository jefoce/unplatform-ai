'use client'

import { isNil } from 'lodash-es'
import { create } from 'zustand'

import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'

export interface ViewedVersion {
  recordId: string
  versionId: string
}

interface HistoryVersionState {
  viewed: ViewedVersion | null
  openVersion: (viewed: ViewedVersion) => void
  clear: () => void
}

/**
 * Version shown in the history viewer stage.
 * Not persisted.
 */
export const useHistoryVersionStore = create<HistoryVersionState>((set) => {
  return {
    viewed: null,
    openVersion: (viewed) => {
      set({ viewed })
    },
    clear: () => {
      set({ viewed: null })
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
