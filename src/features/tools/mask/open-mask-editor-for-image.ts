import { closePreview } from '@/features/preview/preview-store'
import { useHistoryViewerStore } from '@/features/shared/history-viewer-store'
import { requestMaskPrimary } from '@/features/shared/mask-primary-request'
import { setWorkspaceTab } from '@/features/shared/use-workspace-tab'
import type { ImageGridItem } from '@/lib/feed/output-items'

import { openMaskEditor } from './mask-editor-store'

/**
 * Opens the mask editor on one history image and makes it the prompt box mask primary.
 */
export function openMaskEditorForImage(item: ImageGridItem, versionId?: string | null): void {
  requestMaskPrimary(item, versionId ?? undefined)
  setWorkspaceTab('image')
  useHistoryViewerStore.getState().close()
  closePreview()
  openMaskEditor(item, versionId ?? undefined)
}
