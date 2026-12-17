'use client'

import { isNil } from 'lodash-es'
import type { ReactNode } from 'react'

import { Button } from '@/ui/Button'

import { OptionRow } from './option-row'

interface ModelOptionRowProps {
  title: string
  description: string | null
  detail: ReactNode
  leading?: ReactNode
  isSelected: boolean
  isDisabled: boolean
  disabledReason?: string
  isDownloadable: boolean
  isOutdated: boolean
  onSelect: () => void
  onDownload: (() => void) | null
}

/**
 * One full-width model row with an optional download control.
 */
export function ModelOptionRow(props: ModelOptionRowProps) {
  const { title, description, detail, isSelected, isDisabled, disabledReason, isDownloadable } =
    props

  const isReady = isDownloadable && !isNil(props.onDownload)

  const handleDownload = () => {
    props.onDownload?.()
  }

  const downloadLabel = props.isOutdated ? 'Update' : 'Download'

  const download = isReady && (
    <Button
      variant="soft"
      className="h-7 rounded-control px-3 text-xs"
      data-model-download
      onClick={handleDownload}
    >
      {downloadLabel}
    </Button>
  )

  return (
    <OptionRow
      selected={isSelected}
      disabled={isDisabled}
      disabledReason={disabledReason}
      title={title}
      subtitle={description ?? undefined}
      leading={props.leading}
      badge={<span className="block truncate text-xxs text-fg-3">{detail}</span>}
      onSelect={props.onSelect}
      dataModelOption
      trailing={download}
    />
  )
}
