'use client'

import { useHistoryVersionStore, viewedVersionIdOf } from '@/features/shared/history-version-store'
import type { ToolRunView } from '@/features/tools/tool-run-types'

import { runHandlersOf } from '../edit-runs/run-handlers'
import { EditStripRunRow } from './EditStripRunRow'

interface EditStripPendingProps {
  recordId: string
  runs: ToolRunView[]
  onCancel: (id: string) => void
}

/**
 * Versions panel for a first edit, before any edit stack exists.
 */
export function EditStripPending(props: EditStripPendingProps) {
  const { recordId, runs } = props

  const viewed = useHistoryVersionStore((state) => {
    return state.viewed
  })

  const viewedId = viewedVersionIdOf(recordId, viewed)

  const handleOpenRun = (runId: string) => {
    useHistoryVersionStore.getState().openVersion({ recordId, versionId: runId })
  }

  return (
    <div className="mt-3 border-t border-divider pt-2" data-edit-strip="">
      <div className="flex items-center justify-between px-2 pb-1">
        <p className="text-xxs font-medium tracking-wider text-fg-3 uppercase">Versions</p>
      </div>

      <ul className="flex flex-col gap-0.5">
        {runs.map((run) => {
          return (
            <EditStripRunRow
              key={run.id}
              run={run}
              fromNumber={1}
              isCurrent={run.id === viewedId}
              onOpen={handleOpenRun}
              onCancel={props.onCancel}
              {...runHandlersOf(run)}
            />
          )
        })}
      </ul>
    </div>
  )
}
