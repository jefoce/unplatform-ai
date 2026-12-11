'use client'

import { isNil } from 'lodash-es'
import useSWR from 'swr'

import type { EditVersion } from '@/core/schemas/edit-stack'
import type { ImageRecord } from '@/core/schemas/image-record'
import { useHistoryVersionStore, viewedVersionOf } from '@/features/shared/history-version-store'
import { getImage } from '@/lib/api/images'
import { imageRecordKey } from '@/lib/api/swr-keys'
import { type ImageGridItem, imageItems } from '@/lib/feed/output-items'

import type { MaskVersionAction } from './ImageActions'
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
 * Reuse target of a selected mask version, null when it has no parent.
 */
export function maskVersionActionOf(view: MaskVersionGeneration | null): MaskVersionAction | null {
  if (isNil(view)) {
    return null
  }

  const parentVersionId =
    view.version.parentId ?? view.generation.input.maskDoc?.primaryVersionId ?? null

  if (isNil(parentVersionId)) {
    return null
  }

  return { record: view.generation, parentVersionId }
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

  if (isNil(version) || isNil(data)) {
    return null
  }

  return { version, generation: data }
}
