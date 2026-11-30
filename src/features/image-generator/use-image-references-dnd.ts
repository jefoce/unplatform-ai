'use client'

import { useCallback } from 'react'
import { isNil } from 'lodash-es'

import { useReferenceReorder } from '@/features/shared/references/use-reference-reorder'

import { maskRefIdsOf } from './mask-doc'
import { useImageGeneratorStore } from './store'

/**
 * Pointer reorder state and handlers for the image reference chips.
 */
export function useImageReferencesDnd() {
  const isMaskMode = useImageGeneratorStore((state) => {
    return !isNil(state.maskPrimaryImageId)
  })

  const storedReferences = useImageGeneratorStore((state) => {
    return state.references
  })

  const maskDoc = useImageGeneratorStore((state) => {
    return state.maskDoc
  })

  const maskReferences = maskRefIdsOf(maskDoc)
  let references = storedReferences

  if (isMaskMode) {
    references = maskReferences
  }

  const commit = useCallback(
    (order: string[]) => {
      if (isMaskMode) {
        useImageGeneratorStore.getState().moveMaskRefs(order)

        return
      }

      useImageGeneratorStore.setState({ references: order })
    },
    [isMaskMode],
  )

  return useReferenceReorder({ references, commit })
}
