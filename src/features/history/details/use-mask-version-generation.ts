'use client'

import { isNil } from 'lodash-es'
import useSWR from 'swr'

import type { EditVersion } from '@/core/schemas/edit-stack'
import type { ImageRecord } from '@/core/schemas/image-record'
import { useHistoryVersionStore, viewedVersionOf } from '@/features/shared/history-version-store'
import { getImage } from '@/lib/api/images'
import { imageRecordKey } from '@/lib/api/swr-keys'
import { type ImageGridItem } from '@/lib/feed/history-item'
import { imageItems } from '@/lib/feed/image-items'
import { isMaskEditVersion } from '@/lib/mask-version-edit'

import { useEditStack } from './use-edit-stack'

export interface MaskVersionGeneration {
  version: EditVersion
  generation: ImageRecord
}

function generationKey(generationId: string | null): string | null {
  if (isNil(generationId)) {
    return null
  }

  return imageRecordKey(generationId)
}

/**
 * Displayed tile: the mask generation when selected, else the record itself.
 */
export function shownImageItem(
  item: ImageGridItem,
  displayItem: ImageGridItem | null,
): ImageGridItem {
  if (isNil(displayItem)) {
    return item
  }

  return displayItem
}

/**
 * Tile that carries the generation details, null without a selected mask.
 */
export function maskDisplayItemOf(view: MaskVersionGeneration | null): ImageGridItem | null {
  if (isNil(view)) {
    return null
  }

  return imageItems(view.generation)[0] ?? null
}

/**
 * Run behind a Mask edit version or its raw output. Other versions keep the
 * record details, so a generation without a mask doc is not shown.
 */
function maskRunGenerationOf(
  version: EditVersion | null,
  generation: ImageRecord | null,
): MaskVersionGeneration | null {
  if (isNil(version) || isNil(generation)) {
    return null
  }

  if (!isMaskEditVersion(version) && version.hidden !== true) {
    return null
  }

  return { version, generation }
}

/**
 * Generation behind the selected mask version, when there is one.
 */
export function useMaskVersionGeneration(
  recordId: string,
  isEnabled: boolean,
): MaskVersionGeneration | null {
  const { stack } = useEditStack(recordId, isEnabled)

  const viewed = useHistoryVersionStore((state) => {
    return state.viewed
  })

  const version = viewedVersionOf(stack, viewed)
  const generationId = version?.generationId ?? null

  const { data } = useSWR(generationKey(generationId), async () => {
    if (isNil(generationId)) {
      return null
    }

    return getImage(generationId)
  })

  return maskRunGenerationOf(version, data ?? null)
}
