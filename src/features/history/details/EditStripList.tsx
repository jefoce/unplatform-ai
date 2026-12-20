'use client'

import { useEffect, useRef, useState } from 'react'
import { isNil } from 'lodash-es'

import type { EditTreeRow } from '@/core/edits/version-tree'
import type { RecordKind } from '@/core/feed/grid-item'
import type { EditVersion } from '@/core/schemas/edit-stack'
import { handleDismissMaskRun, handleRetryMaskRun } from '@/features/image-generator/retry-mask-run'
import type { CurrentIds } from '@/features/shared/history-version-store'
import type { ToolRunView } from '@/features/tools/tool-run-types'
import { cn } from '@/lib/cn'

import { EditStripRow } from './EditStripRow'
import { EditStripRunRow } from './EditStripRunRow'
import type { EditStripActions } from './use-edit-strip-actions'
import { VERSION_STRIP_MIN_HEIGHT } from './version-strip'

const MASK_RUN_HANDLERS = {
  onRerun: handleRetryMaskRun,
  onDismiss: handleDismissMaskRun,
}

const NO_RUN_HANDLERS = {}

function viewportClass(isCompact: boolean): string {
  if (isCompact) {
    return 'shrink-0'
  }

  return 'min-h-0 grow basis-0'
}

/**
 * Compact rows show two versions and scroll, the viewer fills its space.
 */
function viewportStyle(isCompact: boolean) {
  if (isCompact) {
    return { minHeight: VERSION_STRIP_MIN_HEIGHT, maxHeight: VERSION_STRIP_MIN_HEIGHT }
  }

  return { minHeight: VERSION_STRIP_MIN_HEIGHT }
}

interface EditStripListProps {
  rows: EditTreeRow[]
  runs: ToolRunView[]
  fromNumber: number
  coverId: string
  currentIds: CurrentIds
  recordKind: RecordKind
  isCompact: boolean
  actions: EditStripActions
  onPreview: (version: EditVersion | null) => void
  onCopy: (version: EditVersion) => void
  onCancelRun: (id: string) => void
}

/**
 * Rows in strip order with their callbacks, then one row per running tool.
 * The list fills the leftover panel height and scrolls when the rows overflow it.
 */
export function EditStripList(props: EditStripListProps) {
  const { rows, runs, coverId, isCompact, actions } = props
  const listRef = useRef<HTMLUListElement>(null)
  const [hasOverflow, setHasOverflow] = useState(false)

  useEffect(() => {
    const node = listRef.current

    if (isNil(node)) {
      return
    }

    const measure = () => {
      setHasOverflow(node.scrollHeight - node.clientHeight > 1)
    }

    measure()
    node.addEventListener('scroll', measure)

    let observer: ResizeObserver | null = null

    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(measure)
      observer.observe(node)
    }

    return () => {
      node.removeEventListener('scroll', measure)
      observer?.disconnect()
    }
  }, [rows.length, runs.length])

  const handlePreviewLeave = (): void => {
    props.onPreview(null)
  }

  return (
    <div className={cn('relative flex flex-col', viewportClass(isCompact))}>
      <ul
        ref={listRef}
        className="flex min-h-0 grow basis-0 flex-col overflow-y-auto"
        style={viewportStyle(isCompact)}
        onMouseLeave={handlePreviewLeave}
      >
        {rows.map((row) => {
          return (
            <EditStripRow
              key={row.version.id}
              row={row}
              isCover={row.version.id === coverId}
              isCurrent={row.version.id === props.currentIds.currentVersionId}
              recordKind={props.recordKind}
              isCompact={isCompact}
              onOpen={actions.handleOpen}
              onPreview={props.onPreview}
              onCopy={props.onCopy}
              onSetCover={actions.handleSetCover}
              onDelete={actions.handleDelete}
            />
          )
        })}

        {runs.map((run) => {
          const isMaskRun = run.kind === 'mask'
          const maskHandlers = isMaskRun ? MASK_RUN_HANDLERS : NO_RUN_HANDLERS

          return (
            <EditStripRunRow
              key={run.id}
              run={run}
              fromNumber={props.fromNumber}
              isCurrent={run.id === props.currentIds.currentRunId}
              onOpen={actions.handleOpen}
              onCancel={props.onCancelRun}
              {...maskHandlers}
            />
          )
        })}
      </ul>

      {hasOverflow && (
        <div
          aria-hidden
          data-version-fade=""
          className="pointer-events-none absolute inset-x-0 bottom-0 h-6 bg-linear-to-t from-page-2 to-transparent"
        />
      )}
    </div>
  )
}
