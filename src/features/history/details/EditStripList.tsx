'use client'

import { isNil } from 'lodash-es'
import type { CSSProperties } from 'react'

import type { EditTreeRow } from '@/core/edits/version-tree'
import type { RecordKind } from '@/core/feed/grid-item'
import type { EditVersion } from '@/core/schemas/edit-stack'
import type { ToolRunView } from '@/features/tools/tool-run-status'

import { EditStripRow } from './EditStripRow'
import { EditStripRunRow } from './EditStripRunRow'
import { versionStripVisibleRows } from './version-strip'

interface EditStripListProps {
  rows: EditTreeRow[]
  runs: ToolRunView[]
  recordKind: RecordKind
  fromNumber: number
  coverId: string
  currentId: string
  maxHeight?: number
  onOpen: (version: EditVersion) => void
  onPreview: (version: EditVersion | null) => void
  onSetCover: (version: EditVersion) => void
  onDelete: (version: EditVersion) => void
  onCancelRun: (id: string) => void
}

/**
 * Rows in strip order with their callbacks, then one row per running tool.
 * The list scrolls once it reaches `maxHeight`, and shows every row without it.
 */
export function EditStripList(props: EditStripListProps) {
  const { rows, runs, coverId, maxHeight } = props
  const isCompact = !isNil(maxHeight)
  let visibleRows = Number.POSITIVE_INFINITY

  if (!isNil(maxHeight)) {
    visibleRows = versionStripVisibleRows(maxHeight)
  }

  const hasFade = rows.length + runs.length > visibleRows
  let style: CSSProperties | undefined

  if (!isNil(maxHeight)) {
    style = { maxHeight }
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <ul className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto" style={style}>
        {rows.map((row) => {
          return (
            <EditStripRow
              key={row.version.id}
              row={row}
              recordKind={props.recordKind}
              isCover={row.version.id === coverId}
              isCurrent={row.version.id === props.currentId}
              isCompact={isCompact}
              onOpen={props.onOpen}
              onPreview={props.onPreview}
              onSetCover={props.onSetCover}
              onDelete={props.onDelete}
            />
          )
        })}

        {runs.map((run) => {
          return (
            <EditStripRunRow
              key={run.id}
              run={run}
              fromNumber={props.fromNumber}
              onCancel={props.onCancelRun}
            />
          )
        })}
      </ul>

      {hasFade && (
        <div
          aria-hidden
          data-version-fade=""
          className="pointer-events-none absolute inset-x-0 bottom-0 h-6 bg-linear-to-t from-page-2 to-transparent"
        />
      )}
    </div>
  )
}
