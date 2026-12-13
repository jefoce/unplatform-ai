'use client'

import { isNil } from 'lodash-es'

import type { EditVersion } from '@/core/schemas/edit-stack'
import { imageItems } from '@/lib/feed/output-items'
import { isMaskEditVersion } from '@/lib/mask-version-edit'

import { imageCostInfo, visibleCostText } from './details-info'
import { useVersionGeneration } from './use-version-generation'

interface VersionPriceProps {
  version: EditVersion
}

/**
 * Cost of one visible Mask edit row on its size line, hidden for the raw model output child.
 */
export function VersionPrice(props: VersionPriceProps) {
  const { version } = props
  const generation = useVersionGeneration(version)

  if (!isMaskEditVersion(version) || isNil(generation)) {
    return null
  }

  const item = imageItems(generation)[0]

  if (isNil(item)) {
    return null
  }

  const text = visibleCostText(generation, imageCostInfo(item).text)

  if (text === '') {
    return null
  }

  return (
    <span data-version-price className="text-fg-2">
      {' · '}
      {text}
    </span>
  )
}
