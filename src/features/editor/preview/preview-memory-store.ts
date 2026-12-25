'use client'

import { isNil } from 'lodash-es'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'

import type { PreviewMode } from '@/core/editor/preview-pieces'
import type { EditorClip, EditorProject } from '@/core/editor/types'
import { STORAGE_KEYS } from '@/lib/storage-keys'

import { useEditorStore } from '../editor-store'
import { usePlaybackStore } from '../playback-store'
import { videosNear } from './playables'

/** One finished piece. It lives in a Blob, so only this window's memory holds it. */
export interface StoredPiece {
  clip: EditorClip
  url: string
  bytes: number
}

interface PreviewMemoryState {
  mode: PreviewMode
  isEnabled: boolean

  /** Finished pieces of the open project. A new object on every change. */
  ready: StoredPiece[]
  bytes: number
  isRendering: boolean
  setMode: (mode: PreviewMode) => void
  toggle: () => void
}

export const usePreviewMemory = create<PreviewMemoryState>()(
  persist(
    (set) => {
      return {
        mode: 'performance',
        isEnabled: true,
        ready: [],
        bytes: 0,
        isRendering: false,
        setMode: (mode) => {
          set({ mode })
        },
        toggle: () => {
          set((state) => {
            return { isEnabled: !state.isEnabled }
          })
        },
      }
    },
    {
      name: STORAGE_KEYS.editorPreview,
      partialize: ({ mode, isEnabled }) => {
        return { mode, isEnabled }
      },
    },
  ),
)

/** Pieces that show the project as it is now. A drag changes it on every move, so it has none. */
function currentPieces(): EditorClip[] {
  if (!isNil(useEditorStore.getState().base)) {
    return []
  }

  return usePreviewMemory.getState().ready.map((piece) => {
    return piece.clip
  })
}

/** Finished piece that covers a frame, or null. */
export function finishedClipAt(frame: number): EditorClip | null {
  const found = currentPieces().find((clip) => {
    return frame >= clip.startFrame && frame < clip.startFrame + clip.durationFrames
  })

  return found ?? null
}

/** Videos to keep loaded around a time. The engine and the page must agree on them. */
export function playableVideos(project: EditorProject, timeSec: number): EditorClip[] {
  const { isPlaying } = usePlaybackStore.getState()

  return videosNear({ project, timeSec, finished: currentPieces(), isPlaying })
}
