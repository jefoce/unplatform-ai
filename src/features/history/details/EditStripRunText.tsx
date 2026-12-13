'use client'

import { isNil } from 'lodash-es'

import type { ToolRunView } from '@/features/tools/tool-run-types'

import { EditStripRunPrice } from './EditStripRunPrice'

interface EditStripRunTextProps {
  run: ToolRunView
  fromNumber: number
  detail: string
}

/**
 * Label line and the size or detail line of a run row.
 */
export function EditStripRunText(props: EditStripRunTextProps) {
  const { run, fromNumber, detail } = props
  const size = run.size

  const isMaskMeta =
    run.kind === 'mask' &&
    !run.isFailed &&
    !run.isInterrupted &&
    !run.isWaiting &&
    run.outcome !== 'no-faces'

  const metaSize = isMaskMeta ? size : null

  let secondLine = <p className="truncate text-xxs text-fg-3">{detail}</p>

  if (!isNil(metaSize)) {
    secondLine = (
      <p data-run-meta className="truncate text-xxs text-fg-3 tabular-nums">
        <span data-run-size>{`${String(metaSize.width)}×${String(metaSize.height)}`}</span>
        {!isNil(run.estimatedUsd) && ' · '}
        <EditStripRunPrice run={run} />
      </p>
    )
  }

  return (
    <>
      <p className="flex min-w-0 items-baseline gap-1">
        <span className="truncate text-xs text-fg">{run.label}</span>
        {!isNil(metaSize) && (
          <span className="shrink-0 text-xxs text-fg-3">from V{String(fromNumber)}</span>
        )}
      </p>
      {secondLine}
    </>
  )
}
