import { isNil } from 'lodash-es'

import type { GenerationRecord } from '@/core/schemas/generation-record'
import { sendToTimeline } from '@/features/shared/timeline-handoff'
import type { PanelKind } from '@/features/tools/panel-kind'
import { closeViewers } from '@/features/viewers/close-viewers'
import { copyMediaToClipboard } from '@/lib/clipboard'
import type { HistoryItem, ImageGridItem, VideoGridItem } from '@/lib/feed/history-item'

import { exportEditVersions } from './edit-version-actions'
import { deleteImageItem, reuseImagePrompt, revealImageItem, saveImageItem } from './image-actions'
import type { MenuActions } from './menu-entries'
import { deleteRecord, rerunRecord, saveRecordVideo } from './record-actions'
import { captureFrame, copyPrompt, copySeed, revealRecord } from './record-menu-actions'

interface MenuItem {
  video: VideoGridItem | null
  image: ImageGridItem | null
}

export async function deleteMenuItem(item: MenuItem): Promise<void> {
  const { video, image } = item

  if (video) {
    await deleteRecord(video.source)

    return
  }

  if (image) {
    await deleteImageItem(image)
  }
}

interface MoreMenuActionsParams extends MenuItem {
  inputRecord: GenerationRecord | null
  onRegenerate: () => void
  onRemove: () => void
  onTool: (tool: PanelKind) => void
}

interface CopyMenuParams {
  video: VideoGridItem | null
  image: ImageGridItem | null
  onDownload: () => void
}

function copyMenuClipboard(params: CopyMenuParams): void {
  const { video, image, onDownload } = params

  if (video) {
    void copyMediaToClipboard({
      kind: 'video',
      recordId: video.recordId,
      outputId: null,
      versionId: null,
      onDownload,
    })

    return
  }

  if (image) {
    void copyMediaToClipboard({
      kind: 'image',
      recordId: image.recordId,
      outputId: image.id,
      versionId: null,
      onDownload,
    })
  }
}

/** Opens the timeline and puts the item there. */
function addToTimeline(item: HistoryItem | null): void {
  if (!isNil(item)) {
    closeViewers()
    sendToTimeline(item)
  }
}

/**
 * Handlers shared by the image and video menu entries.
 */
export function useMoreMenuActions(params: MoreMenuActionsParams): MenuActions {
  const { video, image, inputRecord, onRegenerate, onRemove, onTool } = params

  const handleReveal = () => {
    if (video) {
      void revealRecord(video.source)

      return
    }

    if (image) {
      void revealImageItem(image)
    }
  }

  const handleDownload = () => {
    if (video) {
      void saveRecordVideo(video.source)

      return
    }

    if (image) {
      void saveImageItem(image)
    }
  }

  const handleCopy = () => {
    copyMenuClipboard({ video, image, onDownload: handleDownload })
  }

  const handleReuse = () => {
    if (video) {
      void rerunRecord(inputRecord ?? video.source)

      return
    }

    if (image) {
      void reuseImagePrompt(image)
    }
  }

  const handleCaptureLast = () => {
    if (video) {
      void captureFrame(video.source, 'last')
    }
  }

  const handleCaptureFirst = () => {
    if (video) {
      void captureFrame(video.source, 'first')
    }
  }

  const handleCopyPrompt = () => {
    if (video) {
      void copyPrompt(video.source)
    }
  }

  const handleCopySeed = () => {
    if (video) {
      void copySeed(video.source)
    }
  }

  const handleTimeline = () => {
    addToTimeline(video ?? image)
  }

  const recordId = video?.recordId ?? image?.recordId

  const handleExportVersions = () => {
    if (isNil(recordId)) {
      return
    }

    void exportEditVersions(recordId)
  }

  return {
    onRegenerate,
    onReveal: handleReveal,
    onDownload: handleDownload,
    onCopy: handleCopy,
    onReuse: handleReuse,
    onRemove,
    onCaptureLast: handleCaptureLast,
    onCaptureFirst: handleCaptureFirst,
    onCopyPrompt: handleCopyPrompt,
    onCopySeed: handleCopySeed,
    onExportVersions: handleExportVersions,
    onTool,
    onTimeline: handleTimeline,
  }
}
