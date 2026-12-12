import type { UploadsById } from '@/core/api/uploads'

interface UploadsByIdState {
  uploadsById: UploadsById
}

interface UploadsByIdStore {
  (selector: (state: UploadsByIdState) => UploadsById): UploadsById
}

function selectUploadsById(state: UploadsByIdState): UploadsById {
  return state.uploadsById
}

/**
 * Reads the picker upload map from a zustand store hook.
 */
export function useUploadsById(useStore: UploadsByIdStore): UploadsById {
  return useStore(selectUploadsById)
}
