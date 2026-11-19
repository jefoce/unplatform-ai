'use client'

import { type KeyboardEvent, useState } from 'react'
import { isNil } from 'lodash-es'
import { Sparkles } from 'lucide-react'

import type { UpscaleScale } from '@/core/tools/tiling/tile-plan'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { STAGE_PILL_CLASSES } from '@/features/shared/stage-pill'
import type { ImageGridItem } from '@/lib/feed/output-items'
import { Button } from '@/ui/Button'
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/Popover'

import { type UpscaleRunSize, upscaleSourceSize } from './upscale-action'
import { pickUpscaleSource, upscaleSourceKey, UpscaleSources } from './upscale-sources'
import { UpscaleSummary } from './upscale-summary'
import { UpscaleTargets } from './upscale-targets'

export interface UpscaleRunChoice {
  source: ToolAvailabilityEntry
  scale: UpscaleScale
}

interface UpscalePopoverProps {
  item: ImageGridItem
  sources: ToolAvailabilityEntry[]
  isOpen: boolean
  isRunning: boolean
  progress: number | null
  onOpenChange: (isOpen: boolean) => void
  onRun: (choice: UpscaleRunChoice) => void
  priceUsd?: number | null
}

function scaleFor(value: string): UpscaleScale | null {
  if (value === '2') {
    return 2
  }

  if (value === '4') {
    return 4
  }

  return null
}

interface ResultSizeParams {
  item: ImageGridItem
  source: ToolAvailabilityEntry | null
  scale: UpscaleScale
}

interface ContentKeyParams {
  event: KeyboardEvent<HTMLDivElement>
  onClose: () => void
  onRun: () => void
}

function handleContentKey(params: ContentKeyParams): void {
  const { event, onClose, onRun } = params

  if (event.key === 'Escape') {
    event.preventDefault()
    onClose()

    return
  }

  if (event.key !== 'Enter') {
    return
  }

  if (event.target instanceof HTMLElement && !isNil(event.target.closest('[data-upscale-run]'))) {
    return
  }

  event.preventDefault()
  onRun()
}

function resultSizeFor(params: ResultSizeParams): UpscaleRunSize | null {
  const { item, source, scale } = params

  if (source?.engine !== 'builtin') {
    return null
  }

  const size = upscaleSourceSize(item)

  if (isNil(size)) {
    return null
  }

  return { width: size.width * scale, height: size.height * scale }
}

/**
 * Target scale and source picker for one image card.
 */
export function UpscalePopover(props: UpscalePopoverProps) {
  const { item, sources, isOpen, isRunning, progress } = props
  const [sourceId, setSourceId] = useState<string | null>(null)
  const [scale, setScale] = useState<UpscaleScale>(2)

  const selectedSource = pickUpscaleSource(sources, sourceId)
  let selectedKey: string | null = null

  if (!isNil(selectedSource)) {
    selectedKey = upscaleSourceKey(selectedSource)
  }

  const resultSize = resultSizeFor({ item, source: selectedSource, scale })
  const isDisabled = isNil(selectedSource) || isNil(resultSize) || isRunning

  const handleSelectScale = (value: string) => {
    const nextScale = scaleFor(value)

    if (!isNil(nextScale)) {
      setScale(nextScale)
    }
  }

  const handleRun = () => {
    if (isDisabled || isNil(selectedSource)) {
      return
    }

    props.onRun({ source: selectedSource, scale })
    props.onOpenChange(false)
  }

  const handleClose = () => {
    props.onOpenChange(false)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    handleContentKey({ event, onClose: handleClose, onRun: handleRun })
  }

  return (
    <Popover open={isOpen} onOpenChange={props.onOpenChange}>
      <PopoverTrigger asChild>
        <button type="button" aria-label="Tools" className={STAGE_PILL_CLASSES}>
          <Sparkles size={16} aria-hidden />
          Tools
        </button>
      </PopoverTrigger>
      <PopoverContent
        role="dialog"
        aria-label="Upscale"
        data-upscale-popover
        align="end"
        className="w-72 space-y-2"
        onKeyDown={handleKeyDown}
      >
        <p className="px-2 pt-1 text-xs font-medium text-fg-2">Source</p>
        <UpscaleSources sources={sources} selectedKey={selectedKey} onSelect={setSourceId} />

        {selectedSource?.engine === 'builtin' && (
          <>
            <p className="px-2 pt-1 text-xs font-medium text-fg-2">Target</p>
            <UpscaleTargets scale={scale} onSelect={handleSelectScale} />
          </>
        )}

        <UpscaleSummary
          resultSize={resultSize}
          priceUsd={props.priceUsd ?? null}
          isRunning={isRunning}
          progress={progress}
        />

        <div className="flex justify-end gap-2 pt-1">
          <Button size="sm" variant="ghost" onClick={handleClose}>
            Cancel
          </Button>
          <Button
            size="sm"
            variant="primary"
            data-upscale-run
            disabled={isDisabled}
            loading={isRunning}
            onClick={handleRun}
          >
            Upscale
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
