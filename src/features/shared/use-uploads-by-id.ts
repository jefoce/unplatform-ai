import type { UploadsById } from '@/core/api/uploads'

/**
 * State slice that carries the picker upload map.
 */
export interface UploadsByIdState {
  uploadsById: UploadsById
}

interface UploadsByIdStore {
  (selector: (state: UploadsByIdState) => UploadsById): UploadsById
}

/**
 * Selects the picker upload map from a store state.
 */
export function selectUploadsById(state: UploadsByIdState): UploadsById {
  return state.uploadsById
}

/**
 * Reads the picker upload map from a zustand store hook.
 */
export function useUploadsById(useStore: UploadsByIdStore): UploadsById {
  return useStore(selectUploadsById)
}
