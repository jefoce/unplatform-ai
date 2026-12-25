import type { EditorProject } from '@/core/editor/types'
import { useEditorStore } from '@/features/editor/editor-store'
import { discardUnsaved, followProject } from '@/features/editor/project-saver'

import { editorProject } from './editor-project'

let count = 0

export function fresh(name: string): EditorProject {
  count += 1

  const id = `22222222-2222-4222-8222-${String(count).padStart(12, '0')}`

  return { ...editorProject([]), id, name }
}

/** The page follows the store with an effect. */
useEditorStore.subscribe(({ project }) => {
  if (project) {
    followProject(project)
  }
})

export function rename(name: string): void {
  useEditorStore.getState().edit((entry) => {
    return { ...entry, name }
  })
}

export function dropUnsaved(): void {
  const { project } = useEditorStore.getState()

  if (project) {
    discardUnsaved(project)
  }
}

export function openName(): string | undefined {
  return useEditorStore.getState().project?.name
}
