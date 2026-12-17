'use client'

import { useMediaPickerStore } from './store'

export interface GenerationVersion {
  versionId: string | null
  setVersion: (versionId: string) => void
}

/**
 * Selected version for one picker record, shared across its outputs.
 */
export function useGenerationVersion(recordId: string): GenerationVersion {
  const versionId = useMediaPickerStore((state) => {
    return state.versionIds[recordId] ?? null
  })

  const setRecordVersion = useMediaPickerStore((state) => {
    return state.setRecordVersion
  })

  const setVersion = (nextVersionId: string): void => {
    setRecordVersion(recordId, nextVersionId)
  }

  return { versionId, setVersion }
}
