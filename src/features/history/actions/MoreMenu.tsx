'use client'

import { isNil } from 'lodash-es'
import { DropdownMenu as DropdownMenuPrimitive } from 'radix-ui'
import useSWR from 'swr'

import {
  type ToolAvailability,
  toolAvailability,
  type ToolKind,
} from '@/core/edits/tool-availability'
import { getPreset } from '@/core/presets'
import type { EditStack } from '@/core/schemas/edit-stack'
import { closePreview } from '@/features/preview/preview-store'
import { useHistoryViewerStore } from '@/features/shared/history-viewer-store'
import { requestMaskPrimary } from '@/features/shared/mask-primary-request'
import { setWorkspaceTab } from '@/features/shared/use-workspace-tab'
import { openCleanUpEditor, openMaskEditor } from '@/features/tools/mask/mask-editor-store'
import { openToolPanel } from '@/features/tools/open-tool-panel'
import { ALL_ENABLED_TOOLS } from '@/features/tools/tool-menu-items'
import { getEditStack } from '@/lib/api/edits'
import { editStackKey } from '@/lib/api/swr-keys'
import { cn } from '@/lib/cn'
import {
  type HistoryItem,
  type ImageGridItem,
  isVideoItem,
  type VideoGridItem,
} from '@/lib/feed/output-items'
import { revealLabel } from '@/lib/platform/reveal-label'
import { useBoolean } from '@/lib/use-boolean'

import { isCustomActiveRecord } from '../status/status-tone'
import { COMPACT_ROUND_BUTTON_CLASSES, ROUND_BUTTON_CLASSES } from './card-action-styles'
import { DeleteConfirm } from './DeleteConfirm'
import { menuEntries } from './menu-entries'
import { MenuTrigger } from './MenuTrigger'
import { MoreMenuContent } from './MoreMenuContent'
import { cancelInGrace, stopInComfyUI } from './record-menu-actions'
import { regenerateItem } from './regenerate-actions'
import { imageRegenerateDescription, videoRegenerateDescription } from './regenerate-confirm'
import { RegenerateDialog } from './RegenerateDialog'
import { deleteMenuItem, useMoreMenuActions } from './use-more-menu-actions'

function triggerClassOf(variant: 'overlay' | 'panel', isCompact: boolean): string {
  if (variant === 'panel') {
    return 'inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line text-fg-2 transition hover:bg-hover'
  }

  const overlayClass = isCompact ? COMPACT_ROUND_BUTTON_CLASSES : ROUND_BUTTON_CLASSES

  return overlayClass
}

function openToolForItem(item: HistoryItem, tool: ToolKind): void {
  if (tool === 'mask') {
    if (!isVideoItem(item)) {
      openMaskEditorForImage(item)
    }

    return
  }

  if (tool === 'clean_up') {
    if (!isVideoItem(item)) {
      openCleanUpForImage(item)
    }

    return
  }

  const versionId = item.source.edits?.coverId

  if (isNil(versionId)) {
    return
  }

  openToolPanel({ recordId: item.recordId, versionId, tool })
}

function stackKeyFor(params: StackKeyParams): string | null {
  const { recordId, isOpen } = params

  if (!isOpen) {
    return null
  }

  return editStackKey(recordId)
}

interface StackKeyParams {
  recordId: string
  isOpen: boolean
}

function availabilityFor(params: AvailabilityParams): ToolAvailability {
  const { stack, isVideo } = params

  if (isNil(stack)) {
    return ALL_ENABLED_TOOLS
  }

  return toolAvailability({ stack, versionId: stack.coverId, isVideo })
}

interface AvailabilityParams {
  stack: EditStack | undefined
  isVideo: boolean
}

interface MoreMenuProps {
  item: HistoryItem
  onDeleted?: () => void
  className?: string
  variant?: 'overlay' | 'panel'
  isCompact?: boolean
}

interface DeleteCopy {
  label: string
  title: string
  description: string
}

function regenerateDescription(video: VideoGridItem | null, image: ImageGridItem | null): string {
  if (video) {
    return videoRegenerateDescription(video.source)
  }

  if (image) {
    return imageRegenerateDescription(image)
  }

  return ''
}

function deleteCopy(isVideo: boolean): DeleteCopy {
  if (isVideo) {
    return {
      label: 'Delete video',
      title: 'Delete video?',
      description: 'Delete this video and its files? This cannot be undone.',
    }
  }

  return {
    label: 'Delete image',
    title: 'Delete image?',
    description: 'Delete this image? The file is removed from your computer.',
  }
}

function stopOf(video: VideoGridItem | null): (() => void) | null {
  if (isNil(video) || !isCustomActiveRecord(video.source)) {
    return null
  }

  return () => {
    void stopInComfyUI(video.source)
  }
}

function openMaskEditorForImage(image: ImageGridItem | null): void {
  if (isNil(image)) {
    return
  }

  requestMaskPrimary(image)
  setWorkspaceTab('image')
  useHistoryViewerStore.getState().close()
  closePreview()
  openMaskEditor(image)
}

function openCleanUpForImage(image: ImageGridItem | null): void {
  if (isNil(image)) {
    return
  }

  openCleanUpEditor(image, image.source.edits?.coverId ?? null)
}

/**
 * Record actions: frame capture, reference copy, clipboard, reveal, delete.
 */
export function MoreMenu(props: MoreMenuProps) {
  const { item, className, variant = 'overlay' } = props
  const isCompact = props.isCompact === true
  const confirmDialog = useBoolean()
  const regenerateDialog = useBoolean()
  const menuOpen = useBoolean()
  const isVideo = isVideoItem(item)
  const video = isVideo ? item : null
  const image = isVideo ? null : item
  const isCompleted = video ? video.status === 'completed' : image?.output?.status === 'saved'
  const hasFullVideoRefs = !isNil(video) && getPreset(video.source.preset.id).references.video === 0
  const stop = stopOf(video)
  const stackKey = stackKeyFor({ recordId: item.recordId, isOpen: menuOpen.value })
  const { data: stack } = useSWR(stackKey, getEditStack)
  const availability = availabilityFor({ stack, isVideo })

  const handleRemove = () => {
    if (video && cancelInGrace(video.source)) {
      return
    }

    confirmDialog.on()
  }

  const handleTool = (tool: ToolKind) => {
    openToolForItem(item, tool)
  }

  const actions = useMoreMenuActions({
    video,
    image,
    onRegenerate: regenerateDialog.on,
    onRemove: handleRemove,
    onTool: handleTool,
  })

  const entries = menuEntries({
    isVideo: !isNil(video),
    isImage: !isNil(image),
    isCompleted,
    hasFullVideoRefs,
    versionCount: item.versionCount,
    revealLabel: revealLabel(),
    actions,
    availability,
    stop,
  })

  const handleDelete = async () => {
    await deleteMenuItem({ video, image })
  }

  const handleRegenerateConfirm = async () => {
    await regenerateItem(item)
  }

  const triggerClass = triggerClassOf(variant, isCompact)
  const copy = deleteCopy(!isNil(video))
  const description = regenerateDescription(video, image)

  return (
    <>
      <DropdownMenuPrimitive.Root open={menuOpen.value} onOpenChange={menuOpen.set}>
        <MenuTrigger className={cn(triggerClass, className)} />
        <MoreMenuContent entries={entries} />
      </DropdownMenuPrimitive.Root>
      <DeleteConfirm
        open={confirmDialog.value}
        onOpenChange={confirmDialog.set}
        label={copy.label}
        title={copy.title}
        description={copy.description}
        onConfirm={handleDelete}
        onDeleted={props.onDeleted}
      />
      <RegenerateDialog
        open={regenerateDialog.value}
        onOpenChange={regenerateDialog.set}
        description={description}
        onConfirm={handleRegenerateConfirm}
      />
    </>
  )
}
