'use client'

import { useEffect } from 'react'

import { FILL_COLORS } from '@/core/editor/colors'
import { Chip } from '@/ui/Chip'
import { ColorPicker } from '@/ui/color/ColorPicker'
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/Popover'

import { useEditorStore } from '../editor-store'

interface ColorFieldProps {
  label: string
  value: string
  onChange: (color: string) => void
}

/** A color with its hex value. A click opens the picker, and one visit is one undo step. */
export function ColorField(props: ColorFieldProps) {
  const { label, value } = props

  const commit = useEditorStore((state) => {
    return state.commit
  })

  useEffect(() => {
    return commit
  }, [commit])

  return (
    <Popover onOpenChange={commit}>
      <PopoverTrigger asChild>
        <Chip size="bar" aria-label={`${label}: ${value}`} data-color-field className="px-2">
          <span
            aria-hidden
            className="size-4 rounded-full border border-line-strong"
            style={{ backgroundColor: value }}
          />
          <span className="text-xs font-medium tabular-nums">{value.toUpperCase()}</span>
        </Chip>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-60 p-3">
        <ColorPicker value={value} swatches={FILL_COLORS} onChange={props.onChange} />
      </PopoverContent>
    </Popover>
  )
}
