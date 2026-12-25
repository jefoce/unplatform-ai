'use client'

import { isNil } from 'lodash-es'

import { useToolRunById } from '@/features/tools/tool-run-hooks'
import { cancelToolRun } from '@/features/tools/tool-run-status'
import type { ToolRunView } from '@/features/tools/tool-run-types'

import { type ClipRunEntry, useClipRunStore } from './clip-tool-store'

export interface ClipRun {
  text: string

  /** 0 to 100, or null while the tool gives no number. */
  progress: number | null
  cancel: () => void
}

function textOf(entry: ClipRunEntry, view: ToolRunView | null | undefined): string {
  if (isNil(view)) {
    const text = entry.isCancelled ? 'Stopping' : 'Starting'

    return text
  }

  if (view.isWaiting) {
    return 'Waiting'
  }

  return view.label
}

/** Running tool of a clip, or null. */
export function useClipRun(clipId: string): ClipRun | null {
  const entry = useClipRunStore((state) => {
    return state.runs[clipId]
  })

  const view = useToolRunById(entry?.runId ?? '')

  if (isNil(entry)) {
    return null
  }

  const { runId } = entry

  const cancel = () => {
    useClipRunStore.getState().setRun(clipId, { isCancelled: true })

    // Without a number yet, the start cancels the run as soon as it gets one.
    if (!isNil(runId)) {
      void cancelToolRun(runId)
    }
  }

  return { text: textOf(entry, view), progress: view?.progress ?? null, cancel }
}
