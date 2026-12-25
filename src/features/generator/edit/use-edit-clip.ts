'use client'

import { isNil } from 'lodash-es'

import { isNonEmptyString } from '@/core/guards'
import type { UploadItem } from '@/core/schemas/upload-item'

import { useGeneratorStore } from '../store/store'

interface EditClip {
  sourceId: string | null
  clip: UploadItem | undefined
  isBroken: boolean
}

/** Clip in the Edit slot, broken when its file is gone. */
export function useEditClip(): EditClip {
  const sourceId = useGeneratorStore((state) => {
    return state.editSource ?? null
  })

  const clip = useGeneratorStore((state) => {
    if (!isNonEmptyString(sourceId)) {
      return
    }

    return state.uploadsById[sourceId]
  })

  const isBroken = !isNil(sourceId) && (isNil(clip) || clip.missing === true)

  return { sourceId, clip, isBroken }
}
