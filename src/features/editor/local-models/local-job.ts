'use client'

import { isNil } from 'lodash-es'
import { create } from 'zustand'

import type { SplitKind } from '@/core/editor/split-kinds'
import { toastError } from '@/lib/notify'

/** Work a local model does for the timeline. One runs at a time, because each fills the memory. */
export type LocalJobKind = SplitKind | 'captions'

interface LocalJobState {
  kind: LocalJobKind | null
  controller: AbortController | null
  percent: number
}

const IDLE: LocalJobState = { kind: null, controller: null, percent: 0 }

/** It belongs to the editor, so a job goes on while another panel is open. */
export const useLocalJob = create<LocalJobState>(() => {
  return IDLE
})

export interface LocalJobRun {
  signal: AbortSignal
  onProgress: (percent: number) => void
}

interface LocalJobParams {
  kind: LocalJobKind
  failText: string
  run: (params: LocalJobRun) => Promise<void>
}

/** Runs one job, shows its progress and tells when it fails. A second one does not start. */
export async function runLocalJob(params: LocalJobParams): Promise<void> {
  const { kind, failText, run } = params

  if (!isNil(useLocalJob.getState().kind)) {
    return
  }

  const controller = new AbortController()

  useLocalJob.setState({ kind, controller, percent: 0 })

  try {
    await run({
      signal: controller.signal,
      onProgress: (percent) => {
        useLocalJob.setState({ percent })
      },
    })
  } catch (error) {
    if (!controller.signal.aborted) {
      toastError(error, failText)
    }
  } finally {
    useLocalJob.setState(IDLE)
  }
}

export function stopLocalJob(): void {
  useLocalJob.getState().controller?.abort()
}
