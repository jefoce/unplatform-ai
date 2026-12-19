'use client'

import { useEffect } from 'react'
import { isNil } from 'lodash-es'

import { TOOL_CATALOG } from '@/core/tools/tool-catalog'
import type { ToolNumberRange } from '@/core/tools/tool-option-spec-types'
import { ToolDownloadSection } from '@/features/tools/tool-download-section'
import { useBlurPreview } from '@/features/tools/use-blur-preview'
import type { ToolModelDownload } from '@/features/tools/use-tool-model-download'

import { BlurOptionsChip } from './BlurOptionsChip'
import { BlurPreviewOverlay } from './BlurPreviewOverlay'
import { useBlurBarGate } from './use-blur-bar-gate'
import { useBlurPreviewRect } from './use-blur-preview-rect'
import { useBlurPreviewVisibility } from './use-blur-preview-visibility'
import { useToolRunState } from './use-tool-run-state'

interface BlurBarSource {
  recordId: string | null
  uploadId: string | null
  versionId: string | null
}

interface BlurBarPreviewProps {
  label: string
  source: BlurBarSource
  hasAlpha: boolean
  strength: number
  focus: number | null
  strengthRange: ToolNumberRange
  focusRange: ToolNumberRange
  download: ToolModelDownload
  onStrength: (value: number) => void
  onFocus: (value: number) => void
  onAutoFocus: () => void
}

/**
 * Blur chip with a big live preview over the feed while its options are open.
 */
export function BlurBarPreview(props: BlurBarPreviewProps) {
  const { label, source, hasAlpha, strength, focus, download } = props
  const { recordId, uploadId, versionId } = source
  const visibility = useBlurPreviewVisibility()
  const { hideNow, show } = visibility
  const gate = useBlurBarGate({ download, show, hideNow })
  const canPreview = !isNil(recordId) || !isNil(uploadId)
  const isOpen = canPreview && visibility.isVisible
  const geometry = useBlurPreviewRect(isOpen)

  const preview = useBlurPreview({
    recordId,
    uploadId,
    versionId,
    strength,
    focus,
    maxSide: geometry?.maxSide,
    isOpen: isOpen && !isNil(geometry),
    isKeepPrevious: true,
    isPublish: false,
    attempt: gate.attempt,
  })

  const run = useToolRunState({
    toolKind: 'blur_background',
    recordId,
    label: TOOL_CATALOG.blur_background.verb,
  })

  useEffect(() => {
    gate.handleMissingModels(preview.missingModelIds)
  }, [gate, preview.missingModelIds])

  useEffect(() => {
    if (!run.isRunning) {
      return
    }

    hideNow()
  }, [run.isRunning, hideNow])

  useEffect(() => {
    if (!gate.isOptionsOpen) {
      return
    }

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        gate.handleOptionsOpenChange(false)
      }
    }

    window.addEventListener('keydown', handleKeyDown)

    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [gate])

  return (
    <>
      <span className="inline-flex">
        <BlurOptionsChip
          label={label}
          strength={strength}
          focus={focus}
          strengthRange={props.strengthRange}
          focusRange={props.focusRange}
          isOpen={gate.isOptionsOpen}
          onOpenChange={gate.handleOptionsOpenChange}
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
      <ToolDownloadSection title="Download Blur background model?" download={download} />
    </>
  )
}
