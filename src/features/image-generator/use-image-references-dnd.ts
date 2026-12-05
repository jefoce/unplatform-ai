'use client'

import { useCallback } from 'react'

import { useReferenceReorder } from '@/features/shared/references/use-reference-reorder'

import { useImageGeneratorStore } from './store'

/**
 * Pointer reorder state and handlers for the regular image reference chips.
 */
export function useImageReferencesDnd() {
  const references = useImageGeneratorStore((state) => {
    return state.references
  })

  const commit = useCallback((order: string[]) => {
    useImageGeneratorStore.setState({ references: order })
  }, [])

  return useReferenceReorder({ references, commit })
}
