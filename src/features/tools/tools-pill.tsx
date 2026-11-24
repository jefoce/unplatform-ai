'use client'

import { useMemo } from 'react'
import { isNil } from 'lodash-es'
import { Sparkles } from 'lucide-react'

import type { RecordKind } from '@/core/feed/grid-item'
import { defaultModelIdForToolRole } from '@/core/models/model-types'
import type { ToolEdgeMode } from '@/core/tools/tool-inputs'
import { useHistoryVersionStore } from '@/features/shared/history-version-store'
import { STAGE_PILL_CLASSES } from '@/features/shared/stage-pill'
import { type HistoryItem, isImageItem } from '@/lib/feed/output-items'
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/Popover'

import { openCleanUpEditor } from './mask/mask-editor-store'
import { pickToolSource } from './tool-sources'
import { ToolsPillDialogs } from './tools-pill-dialogs'
import { TOOLS_UPSCALE, ToolsPillPanel } from './tools-pill-panel'
import type { UpscaleRunChoice } from './upscale-panel'
import { type MattingRunController, useMattingRun } from './use-matting-run'
import { type ToolModeState, useToolMode } from './use-tool-mode'
import { useToolSources } from './use-tool-sources'
import { type UpscaleRunController, useUpscaleRun } from './use-upscale-run'

interface ToolsPillProps {
  item: HistoryItem
  kind: RecordKind
}

interface ToolHandlersParams {
  item: HistoryItem
  targetVersionId: string | null
  toolMode: ToolModeState
  upscale: UpscaleRunController
  matting: MattingRunController
}

function mattingRoleOf(kind: RecordKind): 'remove_background_video' | 'remove_background' {
  if (kind === 'video') {
    return 'remove_background_video'
  }

  return 'remove_background'
}

function useToolHandlers(params: ToolHandlersParams) {
  const { item, targetVersionId, toolMode, upscale, matting } = params

  const handleUpscaleRun = (choice: UpscaleRunChoice) => {
    void upscale.run([
      {
        item,
        scale: choice.scale,
        modelId: choice.source.modelId,
        fromVersionId: targetVersionId,
      },
    ])
  }

  const handleMattingRun = () => {
    if (isNil(toolMode.selectedSource)) {
      return
    }

    void matting.run([
      { item, source: toolMode.selectedSource, edge: matting.edge, fromVersionId: targetVersionId },
    ])
  }

  const handleDownloadModel = (modelId: string) => {
    if (toolMode.mode === TOOLS_UPSCALE) {
      upscale.openDownload(modelId)

      return
    }

    matting.openDownload(modelId)
  }

  const handleEdgeChange = (edge: ToolEdgeMode) => {
    if (!isNil(matting.versionId)) {
      void matting.applyEdge({ recordId: item.recordId, versionId: matting.versionId, edge })

      return
    }

    matting.setEdge(edge)
  }

  const handleCleanUp = () => {
    toolMode.onClose()

    if (isImageItem(item)) {
      openCleanUpEditor(item, targetVersionId)
    }
  }

  return {
    handleUpscaleRun,
    handleMattingRun,
    handleDownloadModel,
    handleEdgeChange,
    handleCleanUp,
  }
}

/**
 * Stage pill that opens the tool menu, then the chosen tool panel.
 */
export function ToolsPill(props: ToolsPillProps) {
  const { item, kind } = props

  // The first render consumes the request so a later reopen has no target.
  const targetVersionId = useMemo(() => {
    return useHistoryVersionStore.getState().takeToolsRun(item.recordId)?.versionId ?? null
  }, [item.recordId])

  const upscale = useUpscaleRun()
  const matting = useMattingRun()

  const { upscaleSources, mattingSources } = useToolSources(kind)

  const toolMode = useToolMode({
    item,
    firstMatting: pickToolSource({
      sources: mattingSources,
      sourceKey: null,
      defaultModelId: defaultModelIdForToolRole(mattingRoleOf(kind)),
    }),
    onReset: matting.reset,
  })

  const {
    handleUpscaleRun,
    handleMattingRun,
    handleDownloadModel,
    handleEdgeChange,
    handleCleanUp,
  } = useToolHandlers({ item, targetVersionId, toolMode, upscale, matting })

  return (
    <>
      <Popover open={toolMode.isOpen} onOpenChange={toolMode.onOpenChange}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label="Tools"
            data-tool-open={toolMode.isOpen}
            className={STAGE_PILL_CLASSES}
          >
            <Sparkles size={16} aria-hidden />
            Tools
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-auto p-2">
          <ToolsPillPanel
            mode={toolMode.mode}
            kind={kind}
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
            onSelectMattingSource={toolMode.onSelectMattingSource}
            onSelectMask={toolMode.onSelectMask}
            onSelectCleanUp={handleCleanUp}
            onRunUpscale={handleUpscaleRun}
            onRunMatting={handleMattingRun}
            onCancelUpscale={upscale.cancel}
            onCancelMatting={matting.cancel}
            onEdgeChange={handleEdgeChange}
            onDownloadModel={handleDownloadModel}
            onClose={toolMode.onClose}
          />
        </PopoverContent>
      </Popover>

      <ToolsPillDialogs upscale={upscale} matting={matting} />
    </>
  )
}
