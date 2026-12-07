'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'
import { Download, ImagePlus, Sparkles } from 'lucide-react'

import { HISTORY_BATCH_MAX } from '@/core/constants'
import type { ToolAvailability } from '@/core/edits/tool-availability'
import type { ToolKind } from '@/core/tools/tool-kind'
import { UpscalePanel } from '@/features/tools/upscale-panel'
import { cn } from '@/lib/cn'
import type { ImageGridItem } from '@/lib/feed/output-items'
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/Popover'
import { Tooltip } from '@/ui/Tooltip'

import { ACTION_BUTTON_CLASSES } from './selection-action-classes'
import { SelectionToolsMenu } from './SelectionToolsMenu'

function upscaleTitle(canUpscale: boolean, count: number): string {
  if (canUpscale) {
    return `Upscale ${count} selected images`
  }

  return `Select up to ${HISTORY_BATCH_MAX} images`
}

interface ReferenceTitleParams {
  canReference: boolean
  reason: string | null
  count: number
}

function referenceTitle(params: ReferenceTitleParams): string {
  const { canReference, reason, count } = params

  if (!isNil(reason)) {
    return reason
  }

  if (canReference) {
    if (count === 1) {
      return 'Use the selected item as a reference'
    }

    return `Use ${count} selected items as references`
  }

  return 'Select items to use as references'
}

interface DownloadTitleParams {
  canDownload: boolean
  completedCount: number
  noun: string
}

function downloadTitle(params: DownloadTitleParams): string {
  const { canDownload, completedCount, noun } = params

  if (canDownload) {
    return `Download ${completedCount} selected ${noun}`
  }

  return 'Nothing finished to download'
}

interface SelectionToolbarActionHandlers {
  onReference: () => void
  onDownload: () => void
  onClear: () => void
}

interface SelectionToolbarActionsProps {
  count: number
  noun: string
  isVideo: boolean
  completedCount: number
  isBusy: boolean
  canReference: boolean
  referenceReason: string | null
  canUpscale: boolean
  upscaleItems: ImageGridItem[]
  toolAvailability: ToolAvailability
  onTool: (tool: ToolKind) => void
  actions: SelectionToolbarActionHandlers
}

/**
 * Tool menu, reference, upscale and download for the current selection.
 */
export function SelectionToolbarActions(props: SelectionToolbarActionsProps) {
  const { count, noun, isVideo, completedCount, isBusy, canReference, canUpscale } = props
  const { upscaleItems, toolAvailability } = props
  const [isUpscaleOpen, setIsUpscaleOpen] = useState(false)

  const canDownload = completedCount > 0
  const primaryUpscaleItem = upscaleItems[0] ?? null

  const handleCloseUpscale = () => {
    setIsUpscaleOpen(false)
  }

  const handleTool = (tool: ToolKind) => {
    if (tool === 'upscale') {
      setIsUpscaleOpen(true)

      return
    }

    props.onTool(tool)
  }

  const handleUpscaleStarted = () => {
    handleCloseUpscale()
    props.actions.onClear()
  }

  return (
    <>
      <SelectionToolsMenu
        isVideo={isVideo}
        availability={toolAvailability}
        isBusy={isBusy}
        onSelect={handleTool}
      />

      <Tooltip content={referenceTitle({ canReference, reason: props.referenceReason, count })}>
        <span className="inline-flex">
          <button
            type="button"
            aria-label="Reference"
            className={cn(ACTION_BUTTON_CLASSES, 'gap-1.5 px-3.5')}
            disabled={!canReference || isBusy}
            onClick={props.actions.onReference}
          >
            <ImagePlus size={15} aria-hidden />
            Reference
          </button>
        </span>
      </Tooltip>

      <Tooltip content={upscaleTitle(canUpscale, count)}>
        <span className="inline-flex">
          <Popover open={isUpscaleOpen} onOpenChange={setIsUpscaleOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                className={cn(ACTION_BUTTON_CLASSES, 'gap-1.5 px-3.5')}
                disabled={!canUpscale}
              >
                <Sparkles size={15} aria-hidden />
                Upscale
              </button>
            </PopoverTrigger>
            <PopoverContent side="top" align="center" className="w-auto p-2">
              {!isNil(primaryUpscaleItem) && (
                <UpscalePanel
                  item={primaryUpscaleItem}
                  items={upscaleItems}
                  versionId={null}
                  onStarted={handleUpscaleStarted}
                  onClose={handleCloseUpscale}
                />
              )}
            </PopoverContent>
          </Popover>
        </span>
      </Tooltip>

      <Tooltip content={downloadTitle({ canDownload, completedCount, noun })}>
        <span className="inline-flex">
          <button
            type="button"
            className={cn(ACTION_BUTTON_CLASSES, 'gap-1.5 px-3.5')}
            disabled={!canDownload || isBusy}
            onClick={props.actions.onDownload}
          >
            <Download size={15} aria-hidden />
            Download
          </button>
        </span>
      </Tooltip>
    </>
  )
}
