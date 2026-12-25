'use client'

import { isNil } from 'lodash-es'

import type { EditVersion } from '@/core/schemas/edit-stack'
import { imageItems } from '@/lib/feed/image-items'
import { isMaskEditVersion } from '@/lib/mask-version-edit'

import { costInfo, imageCostInfo, visibleCostText } from './details-info'
import { useEditVersionRecord } from './use-edit-version-record'
import { useVersionGeneration } from './use-version-generation'

/**
 * Cost text of one visible Mask edit or video edit row, empty when the row shows none.
 */
export function useVersionPriceText(version: EditVersion): string {
  const generation = useVersionGeneration(version)
  const { record: editRecord } = useEditVersionRecord(version)

  if (!isNil(editRecord)) {
    return visibleCostText(editRecord, costInfo(editRecord).text)
  }

  if (!isMaskEditVersion(version) || isNil(generation)) {
    return ''
  }

  const item = imageItems(generation)[0]

  if (isNil(item)) {
    return ''
  }

  return visibleCostText(generation, imageCostInfo(item).text)
}

interface VersionPriceProps {
  text: string
  hasPrefix: boolean
}

/**
 * Cost of one visible Mask edit row on its size line, hidden for the raw model output child.
 */
export function VersionPrice(props: VersionPriceProps) {
  const { text, hasPrefix } = props

  if (text === '') {
    return null
  }

  return (
    <>
      {hasPrefix && (
        <span aria-hidden data-version-separator className="shrink-0 whitespace-pre">
          {' · '}
        </span>
      )}
      <span data-version-price className="shrink-0 whitespace-nowrap text-fg-2">
        {text}
      </span>
    </>
  )
}
