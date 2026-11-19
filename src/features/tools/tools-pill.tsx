'use client'

import { isNil } from 'lodash-es'
import { Sparkles } from 'lucide-react'

import type { ToolEdgeMode } from '@/core/tools/tool-inputs'
import { STAGE_PILL_CLASSES } from '@/features/shared/stage-pill'
import type { ImageGridItem } from '@/lib/feed/output-items'
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/Popover'

import { MattingDownloadDialog } from './matting-download-dialog'
import { ToolsPillPanel } from './tools-pill-panel'
import { UpscaleDownloadDialog } from './upscale-download-dialog'
import type { UpscaleRunChoice } from './upscale-panel'
import { useMattingRun } from './use-matting-run'
import { useToolMode } from './use-tool-mode'
import { useToolSources } from './use-tool-sources'
import { useUpscaleRun } from './use-upscale-run'

interface ToolsPillProps {
  item: ImageGridItem
}

/**
 * Stage pill that opens the tool menu, then the chosen tool panel.
 */
export function ToolsPill(props: ToolsPillProps) {
  const { item } = props
  const upscale = useUpscaleRun()
  const matting = useMattingRun()

  const { upscaleSources, mattingSources } = useToolSources()
  const firstMatting = mattingSources[0] ?? null
  const toolMode = useToolMode({ itemId: item.id, firstMatting, onReset: matting.reset })

  const handleUpscaleRun = (choice: UpscaleRunChoice) => {
    void upscale.run([{ item, scale: choice.scale }])
  }

  const handleMattingRun = () => {
    if (isNil(toolMode.selectedSource)) {
      return
    }

    void matting.run({ item, source: toolMode.selectedSource, edge: matting.edge })
  }

  const handleEdgeChange = (edge: ToolEdgeMode) => {
    if (!isNil(matting.versionId)) {
      void matting.applyEdge({ recordId: item.recordId, versionId: matting.versionId, edge })

      return
    }

    matting.setEdge(edge)
  }

  return (
    <>
      <Popover open={toolMode.isOpen} onOpenChange={toolMode.onOpenChange}>
        <PopoverTrigger asChild>
          <button type="button" aria-label="Tools" className={STAGE_PILL_CLASSES}>
            <Sparkles size={16} aria-hidden />
            Tools
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-auto p-2">
          <ToolsPillPanel
            mode={toolMode.mode}
            item={item}
            upscaleSources={upscaleSources}
            mattingSources={mattingSources}
            selectedSource={toolMode.selectedSource}
            isUpscaleRunning={upscale.isRunning}
            upscaleProgress={upscale.progress}
            isMattingRunning={matting.isRunning}
            mattingProgress={matting.progress}
            mattingVersionId={matting.versionId}
            mattingEdge={matting.edge}
            mattingStamp={matting.stamp}
            onSelectUpscale={toolMode.onSelectUpscale}
            onSelectMatting={toolMode.onSelectMatting}
            onRunUpscale={handleUpscaleRun}
            onRunMatting={handleMattingRun}
            onEdgeChange={handleEdgeChange}
            onClose={toolMode.onClose}
          />
        </PopoverContent>
      </Popover>

      {upscale.isDialogOpen && (
        <UpscaleDownloadDialog
          onOpenChange={upscale.onDialogOpenChange}
          onReady={upscale.onModelReady}
        />
      )}
      {matting.isDialogOpen && (
        <MattingDownloadDialog
          onOpenChange={matting.onDialogOpenChange}
          onReady={matting.onModelReady}
        />
      )}
    </>
  )
}
