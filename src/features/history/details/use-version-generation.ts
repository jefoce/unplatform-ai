'use client'

import { isNil } from 'lodash-es'
import useSWR from 'swr'

import type { EditVersion } from '@/core/schemas/edit-stack'
import type { ImageRecord } from '@/core/schemas/image-record'
import { getImage } from '@/lib/api/images'
import { imageRecordKey } from '@/lib/api/swr-keys'

import { isVideoEditVersion } from './use-edit-version-record'

/**
 * Image generation behind one edit version, null until it loads or when the
 * version never ran a model.
 */
export function useVersionGeneration(version: EditVersion): ImageRecord | null {
  const generationId = version.generationId ?? null
  let key: string | null = null

  if (!isNil(generationId) && !isVideoEditVersion(version)) {
    key = imageRecordKey(generationId)
  }

  const { data } = useSWR(key, async () => {
    if (isNil(generationId)) {
      return null
    }

    return getImage(generationId)
  })

  return data ?? null
}
