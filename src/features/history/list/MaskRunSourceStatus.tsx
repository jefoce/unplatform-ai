'use client'

import { isNil } from 'lodash-es'

import type { ImageGridItem } from '@/lib/feed/output-items'

import { MaskRunFailed } from './MaskRunFailed'
import { MaskRunRunning } from './MaskRunRunning'

interface MaskRunSourceStatusProps {
  item: ImageGridItem
  poster: string
  radius: string
}

/**
 * Running or failed mask edit drawn in place of the source card media.
 */
export function MaskRunSourceStatus(props: MaskRunSourceStatusProps) {
  const { item, poster, radius } = props
  const badge = item.maskRun

  if (isNil(badge)) {
    return null
  }

  if (badge.isFailed) {
    return <MaskRunFailed badge={badge} radius={radius} />
  }

  return <MaskRunRunning item={item} poster={poster} radius={radius} />
}
