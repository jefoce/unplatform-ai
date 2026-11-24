import { useMaskEditorStore } from '@/features/tools/mask/mask-editor-store'

interface OpenCleanUpParams {
  recordId: string
  versionId: string | null
}

/**
 * Opens the clean up editor on an edit version.
 */
export function openCleanUp(params: OpenCleanUpParams): void {
  const { recordId, versionId } = params

  useMaskEditorStore.getState().open({
    mode: 'clean-up',
    recordId,
    versionId,
    uploadId: null,
    src: '',
    width: 1,
    height: 1,
  })
}
