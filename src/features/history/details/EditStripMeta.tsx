'use client'

import { isNil } from 'lodash-es'

import type { EditVersion } from '@/core/schemas/edit-stack'
import { formatSecondsShort } from '@/lib/format'

import { useVersionPriceText, VersionPrice } from './VersionPrice'

const PROVIDER_LABELS: Record<string, string> = {
  cpu: 'CPU',
  coreml: 'CoreML',
  dml: 'DirectML',
  cuda: 'CUDA',
}

interface EditStripMetaProps {
  version: EditVersion
}

function providerTextOf(epUsed: string | undefined): string {
  if (isNil(epUsed)) {
    return ''
  }

  return PROVIDER_LABELS[epUsed] ?? epUsed
}

function sizeTextOf(version: EditVersion): string {
  if (version.width > 0 && version.height > 0) {
    return `${version.width}×${version.height}`
  }

  return ''
}

function durationTextOf(version: EditVersion): string {
  if (isNil(version.durationSec)) {
    return ''
  }

  const short = formatSecondsShort(version.durationSec).slice(0, -1)

  return `${short} s`
}

function separatorBefore(isShown: boolean): string {
  if (isShown) {
    return ' · '
  }

  return ''
}

/**
 * Size, duration and engine provider under one version label.
 */
export function EditStripMeta(props: EditStripMetaProps) {
  const { version } = props
  const priceText = useVersionPriceText(version)
  const sizeText = sizeTextOf(version)
  const durationText = durationTextOf(version)
  const providerText = providerTextOf(version.epUsed)
  const isSizeShown = sizeText !== ''
  const isBeforePrice = isSizeShown && priceText !== ''
  const isBeforeDuration = isSizeShown || priceText !== ''
  const isBeforeProvider = isBeforeDuration || durationText !== ''
  const durationSeparator = separatorBefore(isBeforeDuration)
  const providerSeparator = separatorBefore(isBeforeProvider)

  return (
    <span data-version-size className="block truncate text-xxs text-fg-3 tabular-nums">
      {sizeText}
      {isBeforePrice && ' · '}
      <VersionPrice text={priceText} />
      {durationText !== '' && (
        <span data-version-duration>
          {durationSeparator}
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
