'use client'

import { pick } from 'lodash-es'
import { Gauge } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'

import { PREVIEW_MODES, type PreviewMode } from '@/core/editor/preview-pieces'
import { isOneOf } from '@/core/guards'
import { formatBytes } from '@/lib/format'
import { CheckItem } from '@/ui/CheckItem'
import { Chip } from '@/ui/Chip'
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/Popover'
import { Spinner } from '@/ui/Spinner'

import { usePreviewMemory } from './preview/preview-memory-store'

interface ModeInfo {
  label: string
  detail: string
}

const MODE_INFO = {
  performance: { label: 'Performance', detail: '960 px. Smooth on every computer' },
  quality: { label: 'Quality', detail: '1920 px. Needs more memory' },
} satisfies Record<PreviewMode, ModeInfo>

/** How sharp the player is, and whether finished parts are kept in memory. */
export function PreviewMenu() {
  const { mode, isEnabled, bytes, isRendering } = usePreviewMemory(
    useShallow((state) => {
      return pick(state, ['mode', 'isEnabled', 'bytes', 'isRendering'])
    }),
  )

  const { setMode, toggle } = usePreviewMemory.getState()
  const memoryDetail = isEnabled ? `${formatBytes(bytes)} in use` : 'Every frame is drawn live'

  const handleMode = (value: string) => {
    if (isOneOf(PREVIEW_MODES, value)) {
      setMode(value)
    }
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Chip
          size="bar"
          data-preview-menu
          aria-label={`Preview: ${MODE_INFO[mode].label}`}
          title={`Preview: ${MODE_INFO[mode].label}`}
          className="w-9 justify-center px-0 text-fg-2 hover:text-fg"
        >
          {isRendering && <Spinner size={15} />}
          {!isRendering && <Gauge size={15} aria-hidden />}
        </Chip>
      </PopoverTrigger>
      <PopoverContent align="end" className="flex w-64 flex-col gap-0.5">
        {PREVIEW_MODES.map((entry) => {
          return (
            <CheckItem
              key={entry}
              value={entry}
              label={MODE_INFO[entry].label}
              detail={MODE_INFO[entry].detail}
              isChecked={entry === mode}
              onSelect={handleMode}
            />
          )
        })}
        <div className="my-1 h-px bg-line-strong" />
        <CheckItem
          value="memory"
          label="Prepare in memory"
          detail={memoryDetail}
          isChecked={isEnabled}
          onSelect={toggle}
        />
      </PopoverContent>
    </Popover>
  )
}
