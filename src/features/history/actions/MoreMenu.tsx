'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'
import { DropdownMenu as DropdownMenuPrimitive } from 'radix-ui'

import type { PricingInfo } from '@/core/pricing/types'
import { useModelEntry } from '@/lib/api/catalog'
import {
  type HistoryItem,
  type ImageGridItem,
  isVideoItem,
  type VideoGridItem,
} from '@/lib/feed/output-items'
import { revealLabel } from '@/lib/platform/reveal-label'
import { useBoolean } from '@/lib/use-boolean'

import { isCustomActiveRecord } from '../status/status-tone'
import { DeleteConfirm } from './DeleteConfirm'
import { menuEntries } from './menu-entries'
import { MenuTrigger } from './MenuTrigger'
import { MoreMenuContent } from './MoreMenuContent'
import { cancelInGrace, stopInComfyUI } from './record-menu-actions'
import { regenerateItem } from './regenerate-actions'
import { imageRegenerateDescription, videoRegenerateDescription } from './regenerate-confirm'
import { RegenerateDialog } from './RegenerateDialog'
import { useMenuTools } from './use-menu-tools'
import { deleteMenuItem, useMoreMenuActions } from './use-more-menu-actions'

interface TriggerLook {
  iconSize: number
}

function triggerLookOf(isCompact: boolean): TriggerLook {
  let iconSize = 15

  if (isCompact) {
    iconSize = 14
  }

  return { iconSize }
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

interface RegenerateDescriptionParams {
  video: VideoGridItem | null
  image: ImageGridItem | null
  pricing: PricingInfo | null
}

function regenerateDescription(params: RegenerateDescriptionParams): string {
  const { video, image, pricing } = params

  if (video) {
    return videoRegenerateDescription(video.source, pricing)
  }

  if (image) {
    return imageRegenerateDescription(image, pricing)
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

/**
 * Record actions: frame capture, reference copy, clipboard, reveal, delete.
 */
export function MoreMenu(props: MoreMenuProps) {
  const { item, className, variant = 'overlay' } = props
  const isCompact = props.isCompact === true
  const [isOpen, setIsOpen] = useState(false)
  const confirmDialog = useBoolean()
  const regenerateDialog = useBoolean()
  const isVideo = isVideoItem(item)
  const entry = useModelEntry(item.source.input.presetId)
  const video = isVideo ? item : null
  const image = isVideo ? null : item
  const isCompleted = video ? video.status === 'completed' : image?.output?.status === 'saved'
  const stop = stopOf(video)
  const { availability, onTool } = useMenuTools({ item, variant, isOpen })

  const handleRemove = () => {
    if (video && cancelInGrace(video.source)) {
      return
    }

    confirmDialog.on()
  }

  const actions = useMoreMenuActions({
    video,
    image,
    onRegenerate: regenerateDialog.on,
    onRemove: handleRemove,
    onTool,
  })

  const entries = menuEntries({
    isVideo: !isNil(video),
    isImage: !isNil(image),
    isCompleted,
    versionCount: item.versionCount,
    revealLabel: revealLabel(),
    actions,
    stop,
    availability,
  })

  const handleDelete = async () => {
    await deleteMenuItem({ video, image })
  }

  const handleRegenerateConfirm = async () => {
    await regenerateItem(item)
  }

  const triggerLook = triggerLookOf(isCompact)

  const copy = deleteCopy(!isNil(video))
  const description = regenerateDescription({ video, image, pricing: entry?.pricing ?? null })

  return (
    <>
      <DropdownMenuPrimitive.Root onOpenChange={setIsOpen}>
        <MenuTrigger className={className} iconSize={triggerLook.iconSize} isCompact={isCompact} />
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
