'use client'

import { create } from 'zustand'

import type { RecordKind } from '@/core/feed/grid-item'
import { referenceSourceFor } from '@/features/shared/history-version-store'
import { setWorkspaceTab } from '@/features/shared/use-workspace-tab'
import type { HistoryItem } from '@/lib/feed/history-item'

/** One History item on its way to the timeline, with the version that is shown. */
export interface TimelineHandoff {
  recordKind: RecordKind
  recordId: string
  outputId: string | null
  versionId: string | null

  /** Name for the clip. The file itself is only named after its id. */
  label: string
}

interface HandoffState {
  waiting: TimelineHandoff[]
}

/**
 * Items wait here until the timeline is open. History must not import the editor,
 * and the editor only loads with its tab.
 */
export const useTimelineHandoff = create<HandoffState>(() => {
  return { waiting: [] }
})

const LABEL_MAX = 80

export function sendToTimeline(item: HistoryItem): void {
  const { versionId = null } = referenceSourceFor(item)
  const { recordKind, recordId } = item
  const isVideo = recordKind === 'video'
  const outputId = isVideo ? null : item.id
  const prompt = item.prompt.trim().slice(0, LABEL_MAX)
  const hasPrompt = prompt !== ''
  const label = hasPrompt ? prompt : item.modelTitle

  useTimelineHandoff.setState((state) => {
    return { waiting: [...state.waiting, { recordKind, recordId, outputId, versionId, label }] }
  })

  setWorkspaceTab('timeline')
}

/** Puts items back that found no place. */
export function returnHandoffs(items: TimelineHandoff[]): void {
  useTimelineHandoff.setState((state) => {
    return { waiting: [...items, ...state.waiting] }
  })
}

/** Everything that waits. A second call gets nothing, so no item is added twice. */
export function takeHandoffs(): TimelineHandoff[] {
  const { waiting } = useTimelineHandoff.getState()

  useTimelineHandoff.setState({ waiting: [] })

  return waiting
}
