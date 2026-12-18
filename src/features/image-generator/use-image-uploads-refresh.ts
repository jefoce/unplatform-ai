'use client'

import { useUploadsRefresh } from '@/lib/use-uploads-refresh'

import { useImageGeneratorStore } from './store'

/**
 * Refreshes image reference uploads. Missing ones stay attached so their
 * tiles can offer Relink and Remove.
 */
export function useImageUploadsRefresh(references: string[], presetId: string): boolean {
  const upsertUploads = useImageGeneratorStore((state) => {
    return state.upsertUploads
  })

  return useUploadsRefresh({
    ids: references,
    upsert: upsertUploads,
    revalidateKey: presetId,
  })
}
