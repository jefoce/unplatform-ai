'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'
import { ChevronDown, Scan } from 'lucide-react'

import { defaultModelIdForToolRole } from '@/core/models/model-types'
import { ModelOptionList } from '@/features/tools/model-option-list'
import {
  modelOptionLabelOrNone,
  pickToolSource,
  sortToolSources,
  toolSourceKey,
  toolSourceKeyOrNull,
} from '@/features/tools/tool-sources'
import { Button } from '@/ui/Button'
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/Popover'
import { Tooltip } from '@/ui/Tooltip'

import type { MaskEditorState } from './mask-editor-state'

interface MaskSegmentButtonProps {
  editor: MaskEditorState
}

/**
 * Segment tool with its tier list folded into a split toolbar button.
 */
export function MaskSegmentButton(props: MaskSegmentButtonProps) {
  const { editor } = props
  const [isOpen, setIsOpen] = useState(false)
  const isActive = editor.tool === 'segment'
  const buttonVariant = isActive ? 'primary' : 'ghost'
  const sorted = sortToolSources(editor.segmentSources)

  const selected = pickToolSource({
    sources: editor.segmentSources,
    sourceKey: editor.segmentSelectedKey,
    defaultModelId: defaultModelIdForToolRole('segment'),
  })

  const tierLabel = modelOptionLabelOrNone(selected)
  const activeKey = toolSourceKeyOrNull(selected)

  const handleSelectTool = () => {
    editor.onToolChange('segment')
  }

  const handleSelectTier = (value: string) => {
    editor.onSelectSegmentModel(value)
    setIsOpen(false)
  }

  const handleDownload = (modelId: string) => {
    const source = editor.segmentSources.find((entry) => {
      return entry.modelId === modelId
    })

    if (!isNil(source)) {
      editor.onSelectSegmentModel(toolSourceKey(source))
    }

    editor.onSegmentDownload(modelId)
    setIsOpen(false)
  }

  return (
    <div data-mask-segment className="flex items-center">
      <Tooltip content="Segment (S)">
        <Button
          size="icon"
          variant={buttonVariant}
          className="rounded-r-none"
          data-demo-tool="segment"
          aria-label="Segment"
          aria-pressed={isActive}
          onClick={handleSelectTool}
        >
          <Scan size={14} aria-hidden />
        </Button>
      </Tooltip>
      <Popover open={isOpen} onOpenChange={setIsOpen}>
        <PopoverTrigger asChild>
          <Button
            size="icon"
            variant={buttonVariant}
            className="w-6 rounded-l-none border-l border-line-strong/40"
            aria-label={`Segment tier, ${tierLabel}`}
            title={tierLabel}
          >
            <ChevronDown size={12} aria-hidden />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-56">
          <ModelOptionList
            label="Segment tier"
            sources={sorted}
            activeKey={activeKey}
            onSelect={handleSelectTier}
            onDownload={handleDownload}
          />
        </PopoverContent>
      </Popover>
    </div>
  )
}
