'use client'

import { isNil } from 'lodash-es'

import { useToolRunById } from '@/features/tools/tool-run-hooks'
import { cancelToolRun } from '@/features/tools/tool-run-status'

import { useClipRunStore } from './clip-tool-store'

export interface ClipRun {
  text: string

  /** 0 to 100, or null while the tool gives no number. */
  progress: number | null
  cancel: () => void
}

/** Running tool of a clip, or null. */
export function useClipRun(clipId: string): ClipRun | null {
  const runId = useClipRunStore((state) => {
    return state.runs[clipId]
  })

  const view = useToolRunById(runId ?? '')

  if (isNil(runId)) {
    return null
  }

  const label = view?.label ?? 'Starting'
  const isWaiting = view?.isWaiting === true
  const text = isWaiting ? 'Waiting' : label

  const cancel = () => {
    void cancelToolRun(runId)
  }

  return { text, progress: view?.progress ?? null, cancel }
}
