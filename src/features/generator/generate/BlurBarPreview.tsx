'use client'

import { useEffect, useState } from 'react'
import { isNil } from 'lodash-es'

import { TOOL_CATALOG } from '@/core/tools/tool-catalog'
import type { ToolNumberRange } from '@/core/tools/tool-option-spec-types'
import { useBlurPreview } from '@/features/tools/use-blur-preview'

import { BlurOptionsChip } from './BlurOptionsChip'
import { BlurPreviewOverlay } from './BlurPreviewOverlay'
import { useBlurPreviewRect } from './use-blur-preview-rect'
import { useBlurPreviewVisibility } from './use-blur-preview-visibility'
import { useToolRunState } from './use-tool-run-state'

interface BlurBarPreviewProps {
  label: string
  recordId: string | null
  versionId: string | null
  hasAlpha: boolean
  strength: number
  focus: number | null
  strengthRange: ToolNumberRange
  focusRange: ToolNumberRange
  onStrength: (value: number) => void
  onFocus: (value: number) => void
  onAutoFocus: () => void
}

/**
 * Blur chip with a big live preview over the feed while its options are open.
 */
export function BlurBarPreview(props: BlurBarPreviewProps) {
  const { label, recordId, versionId, hasAlpha, strength, focus } = props
  const visibility = useBlurPreviewVisibility()
  const [isOptionsOpen, setIsOptionsOpen] = useState(false)
  const canPreview = !isNil(recordId) && !isNil(versionId)
  const isOpen = canPreview && visibility.isVisible
  const { hideNow, show } = visibility

  const handleOptionsOpenChange = (isOpenNow: boolean): void => {
    setIsOptionsOpen(isOpenNow)

    if (isOpenNow) {
      show()

      return
    }

    hideNow()
  }

  const geometry = useBlurPreviewRect(isOpen)

  const preview = useBlurPreview({
    recordId: recordId ?? '',
    versionId,
    strength,
    focus,
    maxSide: geometry?.maxSide,
    isOpen: isOpen && !isNil(geometry),
    isKeepPrevious: true,
    isPublish: false,
  })

  const run = useToolRunState({
    toolKind: 'blur_background',
    recordId,
    label: TOOL_CATALOG.blur_background.verb,
  })

  useEffect(() => {
    if (!run.isRunning) {
      return
    }

    hideNow()
  }, [run.isRunning, hideNow])

  useEffect(() => {
    if (!isOptionsOpen) {
      return
    }

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') {
        return
      }

      setIsOptionsOpen(false)
      hideNow()
    }

    window.addEventListener('keydown', handleKeyDown)

    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOptionsOpen, hideNow])

  return (
    <>
      <span className="inline-flex">
        <BlurOptionsChip
          label={label}
          strength={strength}
          focus={focus}
          strengthRange={props.strengthRange}
          focusRange={props.focusRange}
          isOpen={isOptionsOpen}
          onOpenChange={handleOptionsOpenChange}
          onStrength={props.onStrength}
          onFocus={props.onFocus}
          onAutoFocus={props.onAutoFocus}
        />
      </span>
      {isOpen && !isNil(geometry) && (
        <BlurPreviewOverlay
          rect={geometry.rect}
          preview={preview}
          hasAlpha={hasAlpha}
          focus={focus}
        />
      )}
    </>
  )
}
