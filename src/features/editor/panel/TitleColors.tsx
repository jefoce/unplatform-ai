'use client'

import { isNil } from 'lodash-es'
import { Blend } from 'lucide-react'

import { SECOND_TEXT_COLOR } from '@/core/editor/colors'
import type { ClipTitle } from '@/core/editor/title-schema'

import { changeTitle, editTitle } from '../title/title-commands'
import { ToolButton } from '../ToolButton'
import { ColorField } from './ColorField'

function handleColor(color: string): void {
  changeTitle((title) => {
    return { ...title, color }
  })
}

function handleEndColor(endColor: string): void {
  changeTitle((title) => {
    return { ...title, endColor }
  })
}

function handleGradient(): void {
  editTitle((title) => {
    const isPlain = isNil(title.endColor)
    const endColor = isPlain ? SECOND_TEXT_COLOR : null

    return { ...title, endColor }
  })
}

interface TitleColorsProps {
  title: ClipTitle
}

/** One color, or two that run from top to bottom. */
export function TitleColors(props: TitleColorsProps) {
  const { color, endColor } = props.title

  return (
    <div className="flex h-8 items-center gap-2">
      <span className="w-20 shrink-0 text-xs text-fg-3">Color</span>
      <ColorField label="Text color" value={color} hasSwatches={false} onChange={handleColor} />
      {!isNil(endColor) && (
        <ColorField
          label="Second text color"
          value={endColor}
          hasSwatches={false}
          onChange={handleEndColor}
        />
      )}
      <ToolButton
        label="Two colors"
        icon={Blend}
        isActive={!isNil(endColor)}
        onClick={handleGradient}
      />
    </div>
  )
}
