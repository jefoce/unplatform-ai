'use client'

import { isNil } from 'lodash-es'

import type { EditVersion } from '@/core/schemas/edit-stack'
import { cn } from '@/lib/cn'
import { imageItems } from '@/lib/feed/output-items'
import { isMaskEditVersion } from '@/lib/mask-version-edit'
import { SETTING_CHIP_CLASSES } from '@/ui/Chip'

import { imageCostInfo, visibleCostText } from './details-info'
import { useVersionGeneration } from './use-version-generation'

interface VersionPriceProps {
  version: EditVersion
}

/**
 * Cost chip for one visible Mask edit row, hidden for the Full output child.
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
    <span
      data-price-pill=""
      className={cn(SETTING_CHIP_CLASSES, 'shrink-0 border border-divider bg-transparent text-fg')}
    >
      {text}
    </span>
  )
}
