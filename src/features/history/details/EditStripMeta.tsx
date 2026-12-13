'use client'

import { isNil } from 'lodash-es'
import type { ReactNode } from 'react'

import type { EditVersion } from '@/core/schemas/edit-stack'
import { formatSecondsShort } from '@/lib/format'

const PROVIDER_LABELS: Record<string, string> = {
  cpu: 'CPU',
  coreml: 'CoreML',
  dml: 'DirectML',
  cuda: 'CUDA',
}

interface EditStripMetaProps {
  version: EditVersion
  price?: ReactNode
}

function providerTextOf(epUsed: string | undefined): string {
  if (isNil(epUsed)) {
    return ''
  }

  return PROVIDER_LABELS[epUsed] ?? epUsed
}

/**
 * Size, duration and engine provider under one version label.
 */
export function EditStripMeta(props: EditStripMetaProps) {
  const { version, price } = props
  let sizeText = ''

  if (version.width > 0 && version.height > 0) {
    sizeText = `${version.width}×${version.height}`
  }

  let durationText = ''

  if (!isNil(version.durationSec)) {
    durationText = `${formatSecondsShort(version.durationSec).slice(0, -1)} s`
  }

  const providerText = providerTextOf(version.epUsed)
  const separator = sizeText === '' ? '' : ' · '
  let providerSeparator = ''

  if (sizeText !== '' || !isNil(version.durationSec)) {
    providerSeparator = ' · '
  }

  return (
    <span data-version-size className="block truncate text-xxs text-fg-3 tabular-nums">
      {sizeText}
      {price}
      {!isNil(version.durationSec) && (
        <span data-version-duration>
          {separator}
          {durationText}
        </span>
      )}
      {providerText !== '' && (
        <span data-version-provider>
          {providerSeparator}
          {providerText}
        </span>
      )}
    </span>
  )
}
