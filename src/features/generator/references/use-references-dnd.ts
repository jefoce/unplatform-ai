'use client'

import { useCallback } from 'react'

import { useReferenceReorder } from '@/features/shared/references/use-reference-reorder'

import { useGeneratorStore } from '../store/store'

/**
 * Pointer reorder state and handlers for the references grid.
 */
export function useReferencesDnd(references: string[]) {
  const commit = useCallback((order: string[]) => {
    useGeneratorStore.setState({ references: order })
  }, [])

  return useReferenceReorder({ references, commit })
}
