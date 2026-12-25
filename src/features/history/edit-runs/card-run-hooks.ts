'use client'

import { isEqual, isNil } from 'lodash-es'
import { useStoreWithEqualityFn } from 'zustand/traditional'

import { type ViewedVersion, viewedVersionIdOf } from '@/features/shared/history-version-store'
import {
  useActiveToolRunFor,
  useActiveToolRunsFor,
  useSelectedToolRunFor,
} from '@/features/tools/tool-run-hooks'
import type { ToolRunView } from '@/features/tools/tool-run-types'

import { useEditRunStore } from './edit-run-store'

function useEditRunsFor(recordId: string): ToolRunView[] {
  return useStoreWithEqualityFn(
    useEditRunStore,
    (state) => {
      return state.runs.filter((run) => {
        return run.recordId === recordId
      })
    },
    isEqual,
  )
}

/** Every run that writes into one item: tools, and edits of a video. */
export function useCardRuns(recordId: string): ToolRunView[] {
  const toolRuns = useActiveToolRunsFor(recordId)
  const editRuns = useEditRunsFor(recordId)

  return [...toolRuns, ...editRuns]
}

/** Run still in progress on one item. */
export function useCardRun(recordId: string): ToolRunView | undefined {
  const toolRun = useActiveToolRunFor(recordId)
  const editRuns = useEditRunsFor(recordId)

  const editRun = editRuns.find((run) => {
    return !run.isFailed
  })

  return toolRun ?? editRun
}

/** Run whose row is selected, shown over the media of its item. */
export function useSelectedCardRun(
  recordId: string,
  viewed: ViewedVersion | null,
): ToolRunView | undefined {
  const toolRun = useSelectedToolRunFor(recordId, viewed)
  const editRuns = useEditRunsFor(recordId)
  const viewedId = viewedVersionIdOf(recordId, viewed)

  if (!isNil(toolRun)) {
    return toolRun
  }

  return editRuns.find((run) => {
    return run.id === viewedId && !run.isFailed
  })
}
