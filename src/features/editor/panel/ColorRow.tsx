'use client'

import { ColorField } from './ColorField'

interface ColorRowProps {
  label: string
  value: string
  onChange: (color: string) => void
}

/** One color of a section, in line with its sliders. */
export function ColorRow(props: ColorRowProps) {
  return (
    <div className="flex h-9 items-center gap-1">
      <span className="w-21 shrink-0 text-xs text-fg-2">Color</span>
      <ColorField {...props} />
    </div>
  )
}
