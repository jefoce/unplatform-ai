'use client'

import { type MouseEvent, type ReactNode } from 'react'
import { X } from 'lucide-react'

import { isNonEmptyString } from '@/core/guards'
import { currentSrc, pauseAudio } from '@/lib/audio-player'
import { cn } from '@/lib/cn'
import { Tooltip } from '@/ui/Tooltip'

interface ReferenceRemoveButtonProps {
  label: string
  audioSrc: string
  isAudio: boolean
  overlayClass: string
  isDisabled?: boolean
  disabledHint?: string
  hint?: string
  onRemove: () => void
}

/**
 * Remove control for a reference tile, pausing its audio when playing.
 */
export function ReferenceRemoveButton(props: ReferenceRemoveButtonProps) {
  const { label, audioSrc, isAudio, overlayClass, isDisabled, disabledHint, hint } = props

  const handleRemoveClick = (event: MouseEvent<HTMLButtonElement>): void => {
    event.stopPropagation()

    if (isDisabled === true) {
      return
    }

    if (isAudio && currentSrc() === audioSrc) {
      pauseAudio()
    }

    props.onRemove()
  }

  const button = (
    <button
      type="button"
      onClick={handleRemoveClick}
      aria-label={`Remove ${label}`}
      aria-disabled={isDisabled}
      className={cn(
        'absolute -top-2 -right-2 z-20 size-4 items-center justify-center rounded-chip border border-line bg-surface-2 text-fg',
        overlayClass,
        isDisabled === true && 'cursor-not-allowed opacity-40',
      )}
    >
      <X size={8} />
    </button>
  )

  const tooltip = isDisabled === true ? disabledHint : hint
  let content: ReactNode = button

  if (isNonEmptyString(tooltip)) {
    content = <Tooltip content={tooltip}>{button}</Tooltip>
  }

  return content
}
