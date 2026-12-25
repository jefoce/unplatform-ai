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
    <div className="flex h-7 items-center gap-2">
      <span className="w-20 shrink-0 text-xs text-fg-3">Color</span>
      <ColorField {...props} hasSwatches={false} />
    </div>
  )
}
