'use client'

import type { ToolRunView } from '@/features/tools/tool-run-status'

import { EditStripRunRow } from './EditStripRunRow'

interface EditStripPendingProps {
  runs: ToolRunView[]
  onCancel: (id: string) => void
}

/**
 * Versions panel for a first edit, before any edit stack exists.
 */
export function EditStripPending(props: EditStripPendingProps) {
  const { runs } = props

  return (
    <div className="mt-3 border-t border-divider pt-2" data-edit-strip="">
      <div className="flex items-center justify-between px-2 pb-1">
        <p className="text-xxs font-medium tracking-wider text-fg-3 uppercase">Versions</p>
      </div>

      <ul className="flex flex-col gap-0.5">
        {runs.map((run) => {
          return <EditStripRunRow key={run.id} run={run} fromNumber={1} onCancel={props.onCancel} />
        })}
      </ul>
    </div>
  )
}
