'use client'

import { isNil } from 'lodash-es'

import type { ModelInstallView } from '@/core/models/model-types'
import { type RESTORE_KINDS } from '@/core/tools/restore'
import { formatBytes } from '@/lib/format'

import { ModelOptionRow } from './model-option-row'

type RestoreKind = (typeof RESTORE_KINDS)[number]

interface RestoreRowInfo {
  title: string
  description: string
  modelId: string
}

interface RestoreRowProps {
  rowKind: RestoreKind
  row: RestoreRowInfo
  model: ModelInstallView | undefined
  reason: string | null
  isSelected: boolean
  isDisabled: boolean
  isDownloading: boolean
  onSelect: (kind: RestoreKind) => void
  onDownload: (modelId: string) => void
}

function detailOf(model: ModelInstallView | undefined): string {
  if (isNil(model)) {
    return 'Not installed'
  }

  if (model.state === 'outdated') {
    return `Update available · ${formatBytes(model.totalBytes)}`
  }

  if (model.state !== 'installed') {
    return `Download ${formatBytes(model.totalBytes)}`
  }

  return formatBytes(model.bytesOnDisk)
}

/**
 * One Restore engine row with its state and download control.
 */
export function RestoreRow(props: RestoreRowProps) {
  const { rowKind, row, model, reason, isSelected, isDisabled } = props

  const description = reason ?? row.description
  const isDownloadable = (isNil(model) || model.state !== 'installed') && !props.isDownloading

  const handleSelect = () => {
    props.onSelect(rowKind)
  }

  const handleDownload = () => {
    props.onDownload(row.modelId)
  }

  return (
    <ModelOptionRow
      title={row.title}
      description={description}
      detail={detailOf(model)}
      isSelected={isSelected}
      isDisabled={isDisabled}
      isDownloadable={isDownloadable}
      onSelect={handleSelect}
      onDownload={handleDownload}
    />
  )
}
