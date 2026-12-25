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
} from '@/lib/feed/history-item'
import { revealLabel } from '@/lib/platform/reveal-label'

import { isCustomActiveRecord, isLocalRecord } from '../status/status-tone'
import { confirmDeleteAction } from './confirm-delete'
import { confirmRegenerateAction } from './confirm-regenerate'
import { menuEntries, type MenuStop } from './menu-entries'
import { MenuTrigger } from './MenuTrigger'
import { MoreMenuContent } from './MoreMenuContent'
import { cancelInGrace, stopRecord } from './record-menu-actions'
import { regenerateItem } from './regenerate-actions'
import { imageRegenerateDescription, videoRegenerateDescription } from './regenerate-confirm'
import { useMenuTools } from './use-menu-tools'
import { deleteMenuItem, useMoreMenuActions } from './use-more-menu-actions'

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

function stopOf(video: VideoGridItem | null): MenuStop | null {
  if (isNil(video) || !isCustomActiveRecord(video.source)) {
    return null
  }

  const handleStop = () => {
    void stopRecord(video.source)
  }

  return { isLocal: isLocalRecord(video.source), onStop: handleStop }
}

/**
 * Record actions: frame capture, reference copy, clipboard, reveal, delete.
 */
export function MoreMenu(props: MoreMenuProps) {
  const { item, className, variant = 'overlay' } = props
  const isCompact = props.isCompact === true
  const [isOpen, setIsOpen] = useState(false)
  const isVideo = isVideoItem(item)
  const entry = useModelEntry(item.source.input.presetId)
  const video = isVideo ? item : null
  const image = isVideo ? null : item
  const isCompleted = video ? video.status === 'completed' : image?.output?.status === 'saved'
  const stop = stopOf(video)
  const copy = deleteCopy(!isNil(video))
  const description = regenerateDescription({ video, image, pricing: entry?.pricing ?? null })
  const { availability, onTool, onResetOriginal } = useMenuTools({ item, variant, isOpen })

  const handleConfirmDelete = () => {
    return deleteMenuItem({ video, image })
  }

  const handleRemove = () => {
    if (video && cancelInGrace(video.source)) {
      return
    }

    void confirmDeleteAction({
      label: copy.label,
      title: copy.title,
      description: copy.description,
      onConfirm: handleConfirmDelete,
      onDeleted: props.onDeleted,
    })
  }

  const handleConfirmRegenerate = () => {
    return regenerateItem(item)
  }

  const handleRegenerate = () => {
    void confirmRegenerateAction({
      description,
      onConfirm: handleConfirmRegenerate,
    })
  }

  const actions = useMoreMenuActions({
    video,
    image,
    onRegenerate: handleRegenerate,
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
    onResetOriginal,
  })

  return (
    <DropdownMenuPrimitive.Root onOpenChange={setIsOpen}>
      <MenuTrigger className={className} isCompact={isCompact} />
      <MoreMenuContent entries={entries} />
    </DropdownMenuPrimitive.Root>
  )
}
