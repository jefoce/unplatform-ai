'use client'

import { isNil } from 'lodash-es'
import { FileImage, FileVideo, Plus, X } from 'lucide-react'

import { TOOL_CATALOG } from '@/core/tools/tool-catalog'
import type { ToolKind } from '@/core/tools/tool-kind'
import { ReferenceVersionChip } from '@/features/media-picker/references/ReferenceVersionChip'
import { Button } from '@/ui/Button'

import { openToolInputPicker } from './tool-input-picker'
import type { ToolModeInput } from './tool-mode-store'

interface ToolBarInputProps {
  toolKind: ToolKind
  input: ToolModeInput | null
  onPick: (input: ToolModeInput) => void
  onClear: () => void
}

/**
 * The single input slot tool mode shows in place of the reference area.
 */
export function ToolBarInput(props: ToolBarInputProps) {
  const { toolKind, input } = props
  const mediaKind = TOOL_CATALOG[toolKind].media
  const InputIcon = mediaKind === 'video' ? FileVideo : FileImage

  const handlePick = (): void => {
    openToolInputPicker({ mediaKind, onPick: props.onPick })
  }

  if (!isNil(input)) {
    const handleVersion = (versionId: string): void => {
      props.onPick({ ...input, versionId })
    }

    return (
      <div
        data-tool-bar-input
        className="flex items-center gap-2 rounded-lg border border-line bg-white/5 p-2"
      >
        <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-white/5 text-fg-2">
          <InputIcon size={16} aria-hidden />
        </span>
        <span className="relative min-w-0 flex-1">
          <span className="block truncate text-sm">{input.title}</span>
          {!isNil(input.recordId) && (
            <ReferenceVersionChip
              recordId={input.recordId}
              versionCount={2}
              selectedVersionId={input.versionId}
              onSelect={handleVersion}
            />
          )}
        </span>
        <Button variant="ghost" size="sm" onClick={handlePick}>
          Replace
        </Button>
        <button
          type="button"
          aria-label="Remove input"
          onClick={props.onClear}
          className="flex size-7 items-center justify-center rounded-md text-fg-2 hover:bg-hover-strong"
        >
          <X size={14} aria-hidden />
        </button>
      </div>
    )
  }

  return (
    <button
      type="button"
      data-tool-bar-input
      onClick={handlePick}
      className="flex items-center gap-2 rounded-lg border border-line bg-white/5 p-2 text-left text-sm text-fg-2 hover:bg-hover"
    >
      <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-white/5">
        <Plus size={16} aria-hidden />
      </span>
      Add one {mediaKind}
    </button>
  )
}
