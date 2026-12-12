'use client'

import { useEffect } from 'react'
import { isNil } from 'lodash-es'

import type { PixelSize } from '@/core/media/geometry'
import { TOOL_CATALOG } from '@/core/tools/tool-catalog'
import { useBlurPreview } from '@/features/tools/use-blur-preview'
import { Popover, PopoverAnchor, PopoverContent } from '@/ui/Popover'

import { previewBoxOf } from './blur-preview-box'
import { BlurOptionsChip } from './BlurOptionsChip'
import { BlurPreviewContent } from './BlurPreviewContent'
import { useBlurPreviewVisibility } from './use-blur-preview-visibility'
import { useToolRunState } from './use-tool-run-state'

function preventFocus(event: Event): void {
  event.preventDefault()
}

interface BlurBarPreviewProps {
  label: string
  recordId: string | null
  versionId: string | null
  hasAlpha: boolean
  sourceSize: PixelSize | null
  strength: number
  focus: number | null
  onStrength: (value: number) => void
  onFocus: (value: number) => void
  onAutoFocus: () => void
}

/**
 * Blur chip with a live, decorative preview over the selected source.
 * The preview is rendered above the chips, away from the action button.
 */
export function BlurBarPreview(props: BlurBarPreviewProps) {
  const { label, recordId, versionId, hasAlpha, sourceSize, strength, focus } = props
  const visibility = useBlurPreviewVisibility()
  const canPreview = !isNil(recordId) && !isNil(versionId)
  const isOpen = canPreview && visibility.isVisible

  const preview = useBlurPreview({
    recordId: recordId ?? '',
    versionId,
    strength,
    focus,
    isOpen,
    isKeepPrevious: true,
    isPublish: false,
  })

  const run = useToolRunState({
    toolKind: 'blur_background',
    recordId,
    label: TOOL_CATALOG.blur_background.verb,
  })

  const { hideNow } = visibility

  useEffect(() => {
    if (run.isRunning) {
      hideNow()
    }
  }, [run.isRunning, hideNow])

  useEffect(() => {
    if (!visibility.isVisible) {
      return
    }

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        hideNow()
      }
    }

    window.addEventListener('keydown', handleKeyDown)

    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [visibility.isVisible, hideNow])

  return (
    <Popover open={isOpen}>
      <PopoverAnchor asChild>
        <span className="inline-flex">
          <BlurOptionsChip
            label={label}
            strength={strength}
            focus={focus}
            visibility={visibility}
            onStrength={props.onStrength}
            onFocus={props.onFocus}
            onAutoFocus={props.onAutoFocus}
          />
        </span>
      </PopoverAnchor>
      <PopoverContent
        side="top"
        align="start"
        sideOffset={8}
        aria-hidden
        tabIndex={-1}
        onOpenAutoFocus={preventFocus}
        className="pointer-events-none w-auto min-w-0 max-w-none overflow-hidden rounded-card p-1"
      >
        <BlurPreviewContent preview={preview} hasAlpha={hasAlpha} box={previewBoxOf(sourceSize)} />
      </PopoverContent>
    </Popover>
  )
}
