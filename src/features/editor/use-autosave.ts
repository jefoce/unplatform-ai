'use client'

import { useEffect } from 'react'
import { isNil } from 'lodash-es'

import type { EditorProject } from '@/core/editor/types'

import { followProject, saveNow } from './project-saver'

function handleHidden(): void {
  if (document.visibilityState === 'hidden') {
    void saveNow()
  }
}

/** Saves changes on their own, and at once when the tab or the window goes away. */
export function useAutosave(project: EditorProject | null): void {
  useEffect(() => {
    if (!isNil(project)) {
      followProject(project)
    }
  }, [project])

  useEffect(() => {
    document.addEventListener('visibilitychange', handleHidden)

    return () => {
      document.removeEventListener('visibilitychange', handleHidden)
      void saveNow()
    }
  }, [])
}
