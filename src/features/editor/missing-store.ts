'use client'

import { isNil } from 'lodash-es'
import { create } from 'zustand'

import type { EditorClip } from '@/core/editor/types'
import { fetchEditorProject } from '@/lib/api/editor'

import { useEditorStore } from './editor-store'

/** `relinking` is the source that waits for another file. The media list then replaces it. */
interface MissingState {
  relinking: string | null

  /** Goes up with every pick and every cancel. An answer to an older one comes too late. */
  request: number

  /** Sources of the open project whose file is gone. */
  refs: string[]
}

export const useMissing = create<MissingState>(() => {
  return { refs: [], relinking: null, request: 0 }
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

function nextRequest(relinking: string | null): number {
  const request = useMissing.getState().request + 1

  useMissing.setState({ relinking, request })

  return request
}

export interface RelinkRequest {
  fromRef: string
  isCurrent: () => boolean
}

/** Call it at the click, before anything loads. Null while no file is being replaced. */
export function takeRelink(): RelinkRequest | null {
  const { relinking } = useMissing.getState()

  if (isNil(relinking)) {
    return null
  }

  const request = nextRequest(relinking)

  return {
    fromRef: relinking,
    isCurrent: () => {
      return useMissing.getState().request === request
    },
  }
}

export function startRelink(ref: string): void {
  nextRequest(ref)
  useEditorStore.getState().setPanel('media')
}

export function stopRelink(): void {
  nextRequest(null)
}

// Leaving the media list or the project means that no file is being picked any more.
useEditorStore.subscribe((state, before) => {
  if (before.panel === 'media' && state.panel !== 'media') {
    stopRelink()
  }

  // The missing files belong to the project before.
  if (before.project?.id !== state.project?.id) {
    stopRelink()
  }
})
