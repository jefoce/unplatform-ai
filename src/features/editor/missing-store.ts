'use client'

import { isNil } from 'lodash-es'
import { create } from 'zustand'

import type { EditorClip } from '@/core/editor/types'
import { fetchEditorProject } from '@/lib/api/editor'

import { useEditorStore } from './editor-store'

/** `relinking` is the source that waits for another file. The media list then replaces it. */
interface MissingState {
  relinking: string | null

  /** Sources of the open project whose file is gone. */
  refs: string[]
}

export const useMissing = create<MissingState>(() => {
  return { refs: [], relinking: null }
})

/** Looks again, because files can go and come back while the tab is not in front. */
export async function checkMissing(): Promise<void> {
  const id = useEditorStore.getState().project?.id

  if (isNil(id)) {
    return
  }

  try {
    const { missingRefs } = await fetchEditorProject(id)

    if (useEditorStore.getState().project?.id === id) {
      useMissing.setState({ refs: missingRefs })
    }
  } catch {
    // A new project is not on disk yet, so nothing of it can be missing.
  }
}

export function useIsMissing(clip: EditorClip): boolean {
  return useMissing((state) => {
    return state.refs.includes(clip.sourceRef)
  })
}

export function startRelink(ref: string): void {
  useMissing.setState({ relinking: ref })
  useEditorStore.getState().setPanel('media')
}

export function stopRelink(): void {
  useMissing.setState({ relinking: null })
}

// Leaving the media list means that no file is being picked any more.
useEditorStore.subscribe((state, before) => {
  if (before.panel === 'media' && state.panel !== 'media') {
    stopRelink()
  }
})
