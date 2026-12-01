'use client'

import { isNil } from 'lodash-es'
import { FileImage, FileVideo, Plus, X } from 'lucide-react'
import type { ReactNode } from 'react'

import type { MediaKind } from '@/core/media/media-types'
import { TOOL_CATALOG } from '@/core/tools/tool-catalog'
import type { ToolKind } from '@/core/tools/tool-kind'
import { Button } from '@/ui/Button'

import type { ToolInputDisplay } from './tool-input-display-types'
import { openToolInputPicker } from './tool-input-picker'
import type { ToolModeInput } from './tool-mode-store'
import { ToolInputVersionBadge } from './ToolInputVersionBadge'

interface ToolBarInputProps {
  toolKind: ToolKind
  input: ToolModeInput | null
  display: ToolInputDisplay
  mediaKind?: MediaKind
  anchorKey: string
  placement?: 'right' | 'top'
  width?: 'anchor' | 'default'
  isLiquid?: boolean
  onPick: (input: ToolModeInput) => void
  onClear: () => void
}

const SLOT_CLASSES = 'flex h-36 w-full items-center gap-3 rounded-2xl p-4'
const SLOT_GLASS_CLASSES = `${SLOT_CLASSES} border border-line bg-black/10`

const SLOT_EMPTY_CLASSES =
  'flex h-36 w-full flex-col items-center justify-center gap-3 rounded-2xl p-4 text-sm text-fg-2 hover:bg-hover-strong'

const SLOT_EMPTY_GLASS_CLASSES = `${SLOT_EMPTY_CLASSES} border border-line glass-control`

/**
 * The single input slot tool mode shows in place of the reference area.
 */
export function ToolBarInput(props: ToolBarInputProps) {
  const { toolKind, input, display } = props
  const catalogMedia = TOOL_CATALOG[toolKind].media
  const mediaKind = props.mediaKind ?? catalogMedia
  const InputIcon = mediaKind === 'video' ? FileVideo : FileImage
  const slotClasses = props.isLiquid === true ? SLOT_CLASSES : SLOT_GLASS_CLASSES
  const emptyClasses = props.isLiquid === true ? SLOT_EMPTY_CLASSES : SLOT_EMPTY_GLASS_CLASSES

  const handlePick = (): void => {
    openToolInputPicker({
      mediaKind,
      anchorKey: props.anchorKey,
      placement: props.placement,
      width: props.width,
      onPick: props.onPick,
    })
  }

  if (!isNil(input)) {
    const handleVersion = (versionId: string): void => {
      props.onPick({ ...input, versionId })
    }

    const title = display.title ?? input.title

    let thumb: ReactNode = (
      <span className="flex size-20 shrink-0 items-center justify-center rounded-xl glass-control text-fg-2">
        <InputIcon size={28} aria-hidden />
      </span>
    )

    if (!isNil(display.thumbSrc)) {
      thumb = (
        // eslint-disable-next-line @next/next/no-img-element -- server-sized thumb from /api/thumbs
        <img
          src={display.thumbSrc}
          alt=""
          className="size-20 shrink-0 rounded-xl object-cover"
          data-tool-bar-input-thumb
        />
      )
    }

    return (
      <div data-tool-bar-input className={slotClasses}>
        <span className="relative size-20 shrink-0">
          {thumb}
          <ToolInputVersionBadge input={input} display={display} onVersion={handleVersion} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm" data-tool-bar-input-title>
            {title}
          </span>
        </span>
        <Button variant="ghost" size="sm" onClick={handlePick}>
          Replace
        </Button>
        <button
          type="button"
          aria-label="Remove input"
          onClick={props.onClear}
          className="flex size-7 items-center justify-center rounded-md text-fg-2 hover:bg-hover-strong"
        >
          <X size={14} aria-hidden />
        </button>
      </div>
    )
  }

  return (
    <button type="button" data-tool-bar-input onClick={handlePick} className={emptyClasses}>
      <span className="flex aspect-square w-16 items-center justify-center rounded-xl glass-control text-fg-2">
        <Plus size={18} aria-hidden />
      </span>
      Add one {mediaKind}
    </button>
  )
}
