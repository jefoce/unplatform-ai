'use client'

import { isNil } from 'lodash-es'
import { toast } from 'sonner'
import { create } from 'zustand'

import { growthProblem } from '@/core/editor/project-problem'
import { findClip } from '@/core/editor/timeline-math'
import type { EditorProject } from '@/core/editor/types'

export const EDITOR_PANELS = ['media', 'text', 'clip', 'effects', 'tools', 'mixer'] as const

export type EditorPanelId = (typeof EDITOR_PANELS)[number]

const HISTORY_MAX = 100

type ProjectChange = (project: EditorProject) => EditorProject

interface EditorState {
  project: EditorProject | null
  past: EditorProject[]
  future: EditorProject[]

  /** Project before the running drag. Null when nothing is being dragged. */
  base: EditorProject | null
  selectedId: string | null

  /** Clips picked in addition with Shift or Cmd. Panels show only `selectedId`. */
  extraIds: string[]
  panel: EditorPanelId
  isSnapping: boolean

  /**
   * True after a finished step, so clips and canvas glide to their new place.
   * Drags and zoom turn it off, because they must stick to the pointer.
   */
  isGliding: boolean

  /** Frame of the snap guide while an edge sticks to something. */
  guideFrame: number | null
  load: (project: EditorProject | null) => void

  /** One finished change, one undo step. A change that makes the project too large is refused. */
  edit: (change: ProjectChange) => void

  /**
   * A change while dragging. It always starts from the project before the drag.
   * It stops where the project would get too large.
   */
  drag: (change: ProjectChange) => void

  /** Ends a drag as one undo step. */
  commit: () => void

  /** Drops a drag and puts the project back. */
  cancelDrag: () => void
  undo: () => void
  redo: () => void
  select: (clipId: string | null) => void

  /** Adds a clip to the selection or takes it out. */
  toggle: (clipId: string) => void
  selectMany: (clipIds: string[]) => void
  setPanel: (panel: EditorPanelId) => void
  toggleSnapping: () => void
  setGuide: (frame: number | null) => void
  stopGliding: () => void
}

function keepSelection(project: EditorProject, selectedId: string | null): string | null {
  return findClip(project, selectedId)?.id ?? null
}

function keepExtras(project: EditorProject, ids: string[]): string[] {
  return ids.filter((id) => {
    return !isNil(findClip(project, id))
  })
}

type HistoryStep = Partial<
  Pick<
    EditorState,
    'project' | 'past' | 'future' | 'base' | 'selectedId' | 'extraIds' | 'isGliding'
  >
>

function stepBack(state: EditorState): HistoryStep {
  const { past, project, future, selectedId, extraIds } = state
  const previous = past.at(-1)

  if (isNil(previous) || isNil(project)) {
    return {}
  }

  return {
    project: previous,
    past: past.slice(0, -1),
    future: [project, ...future],
    base: null,
    isGliding: true,
    selectedId: keepSelection(previous, selectedId),
    extraIds: keepExtras(previous, extraIds),
  }
}

function stepForward(state: EditorState): HistoryStep {
  const { past, project, future, selectedId, extraIds } = state
  const [next, ...rest] = future

  if (isNil(next) || isNil(project)) {
    return {}
  }

  return {
    project: next,
    past: [...past, project],
    future: rest,
    base: null,
    isGliding: true,
    selectedId: keepSelection(next, selectedId),
    extraIds: keepExtras(next, extraIds),
  }
}

/** State without a project. Opening one starts from here. */
const EMPTY_STATE = {
  project: null,
  past: [],
  future: [],
  base: null,
  selectedId: null,
  extraIds: [],
  panel: 'media',
  isGliding: false,
  guideFrame: null,
} satisfies Partial<EditorState>

type SelectionActions = Pick<EditorState, 'select' | 'toggle' | 'selectMany'>

type SetState = (change: Partial<EditorState>) => void

function selectionActions(set: SetState, get: () => EditorState): SelectionActions {
  return {
    select: (clipId) => {
      const { panel } = get()

      get().commit()

      if (isNil(clipId)) {
        set({ selectedId: null, extraIds: [] })

        return
      }

      // A click on a clip means "change this", so the lists of new things step aside.
      const isAdding = panel === 'media' || panel === 'text'
      const nextPanel = isAdding ? 'clip' : panel

      set({ selectedId: clipId, extraIds: [], panel: nextPanel })
    },
    toggle: (clipId) => {
      const { selectedId, extraIds, select } = get()

      if (isNil(selectedId)) {
        select(clipId)

        return
      }

      const rest = extraIds.filter((id) => {
        return id !== clipId
      })

      if (clipId === selectedId) {
        set({ selectedId: rest.at(-1) ?? null, extraIds: rest.slice(0, -1) })

        return
      }

      if (rest.length === extraIds.length) {
        rest.push(clipId)
      }

      set({ extraIds: rest })
    },
    selectMany: (clipIds) => {
      const [first = null, ...rest] = clipIds

      set({ selectedId: first, extraIds: rest })
    },
  }
}

export const useEditorStore = create<EditorState>((set, get) => {
  return {
    ...EMPTY_STATE,
    isSnapping: true,
    load: (project) => {
      set({ ...EMPTY_STATE, project })
    },
    edit: (change) => {
      get().commit()

      const { project } = get()

      if (isNil(project)) {
        return
      }

      const next = change(project)
      const problem = growthProblem(project, next)

      if (!isNil(problem)) {
        toast.error(problem)

        return
      }

      set({ base: project, project: next })
      get().commit()
      set({ isGliding: true })
    },
    drag: (change) => {
      const base = get().base ?? get().project

      if (isNil(base)) {
        return
      }

      const next = change(base)

      if (isNil(growthProblem(base, next))) {
        set({ base, project: next, isGliding: false })
      }
    },
    commit: () => {
      const { base, project, past, selectedId, extraIds } = get()

      if (isNil(base) || isNil(project)) {
        return
      }

      set({ base: null, guideFrame: null })

      if (base !== project) {
        set({
          past: [...past, base].slice(-HISTORY_MAX),
          future: [],
          selectedId: keepSelection(project, selectedId),
          extraIds: keepExtras(project, extraIds),
        })
      }
    },
    cancelDrag: () => {
      const { base } = get()

      if (!isNil(base)) {
        set({ project: base, base: null, guideFrame: null })
      }
    },
    undo: () => {
      // A color still being picked is a step of its own.
      get().commit()
      set(stepBack)
    },
    redo: () => {
      get().commit()
      set(stepForward)
    },
    ...selectionActions(set, get),
    setPanel: (panel) => {
      set({ panel })
    },
    toggleSnapping: () => {
      set((state) => {
        return { isSnapping: !state.isSnapping }
      })
    },
    stopGliding: () => {
      set({ isGliding: false })
    },
    setGuide: (guideFrame) => {
      set({ guideFrame })
    },
  }
})

/** The selected clip, or null. */
export function useSelectedClip() {
  return useEditorStore((state) => {
    if (isNil(state.project)) {
      return null
    }

    return findClip(state.project, state.selectedId)
  })
}

/** Frame rate of the open project. */
export function useProjectFps(): number {
  return useEditorStore((state) => {
    return state.project?.fps ?? 1
  })
}

/** Every picked clip, the main one first. */
export function selectedIds(): string[] {
  const { selectedId, extraIds } = useEditorStore.getState()

  if (isNil(selectedId)) {
    return []
  }

  return [selectedId, ...extraIds]
}
