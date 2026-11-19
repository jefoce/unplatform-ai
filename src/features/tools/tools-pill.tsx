'use client'

import { useState } from 'react'
import useSWR from 'swr'

import { toolsAvailableKey } from '@/lib/api/swr-keys'
import { availableTools } from '@/lib/api/tools'
import type { ImageGridItem } from '@/lib/feed/output-items'

import { UpscaleDownloadDialog } from './upscale-download-dialog'
import { UpscalePopover, type UpscaleRunChoice } from './upscale-popover'
import { useUpscaleRequestStore } from './upscale-request'
import { useUpscaleRun } from './use-upscale-run'

interface ToolsPillProps {
  item: ImageGridItem
}

/**
 * Stage pill that opens the upscale picker for one saved image.
 */
export function ToolsPill(props: ToolsPillProps) {
  const { item } = props
  const [isOpen, setIsOpen] = useState(false)

  const requestedId = useUpscaleRequestStore((state) => {
    return state.outputId
  })

  const upscale = useUpscaleRun()

  const { data } = useSWR(toolsAvailableKey({ role: 'upscale', kind: 'image' }), () => {
    return availableTools({ role: 'upscale', kind: 'image' })
  })

  const isRequested = requestedId === item.id

  const handleOpenChange = (isNextOpen: boolean) => {
    setIsOpen(isNextOpen)

    if (!isNextOpen) {
      useUpscaleRequestStore.getState().clear()
    }
  }

  const handleRun = (choice: UpscaleRunChoice) => {
    void upscale.run([{ item, scale: choice.scale }])
  }

  return (
    <>
      <UpscalePopover
        item={item}
        sources={data ?? []}
        isOpen={isOpen || isRequested}
        isRunning={upscale.isRunning}
        progress={upscale.progress}
        onOpenChange={handleOpenChange}
        onRun={handleRun}
      />
      {upscale.isDialogOpen && (
        <UpscaleDownloadDialog
          onOpenChange={upscale.onDialogOpenChange}
          onReady={upscale.onModelReady}
        />
      )}
    </>
  )
}
