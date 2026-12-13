'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'
import { Pencil } from 'lucide-react'

import { isNonEmptyString } from '@/core/guards'
import { cn } from '@/lib/cn'
import { Textarea } from '@/ui/form/Textarea'
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/Popover'

import type { MaskAreaItem } from './mask-area-model'

interface MaskAreaControlsProps {
  area: MaskAreaItem
  number: number
  isSelected: boolean
  promptMaxChars: number | null
  onSetPrompt: (id: string, prompt: string) => void
  onOpenOptions: () => void
  onPointerDown?: (event: React.PointerEvent<HTMLButtonElement>) => void
  onPointerMove?: (event: React.PointerEvent<HTMLButtonElement>) => void
  onPointerUp?: (event: React.PointerEvent<HTMLButtonElement>) => void
  onPointerCancel?: (event: React.PointerEvent<HTMLButtonElement>) => void
  className?: string
}

function firstLineOf(text: string): string {
  return text.split('\n')[0]?.trim() ?? ''
}

/**
 * Number and text controls for one area. The number is the move handle and the
 * pencil opens the draft text field.
 */
export function MaskAreaControls(props: MaskAreaControlsProps) {
  const { area, promptMaxChars } = props
  const [isTextOpen, setIsTextOpen] = useState(false)
  const hasText = isNonEmptyString(area.prompt)
  const textClass = hasText ? 'text-accent' : 'text-fg'
  const textState = hasText ? 'filled' : 'add'
  let textTooltip = `Edit text for area ${String(props.number)}`

  if (hasText) {
    textTooltip = firstLineOf(area.prompt)
  }

  const maxLength = promptMaxChars ?? undefined

  const handleChange = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
    props.onSetPrompt(area.id, event.target.value)
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault()
      setIsTextOpen(false)
    }
  }

  return (
    <div
      className={cn(
        'pointer-events-auto flex items-center overflow-hidden rounded-control glass-control',
        props.isSelected === true && 'ring-2 ring-fg/80',
        props.className,
      )}
    >
      <button
        type="button"
        data-mask-area-number
        aria-label={`Move area ${String(props.number)}`}
        title={`Drag to move area ${String(props.number)}`}
        onPointerDown={props.onPointerDown}
        onPointerMove={props.onPointerMove}
        onPointerUp={props.onPointerUp}
        onPointerCancel={props.onPointerCancel}
        onDoubleClick={props.onOpenOptions}
        className="flex size-5 cursor-move touch-none items-center justify-center text-xxs font-semibold text-fg"
      >
        {props.number}
      </button>

      <Popover open={isTextOpen} onOpenChange={setIsTextOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            data-mask-area-text={textState}
            aria-label={`Edit text for area ${String(props.number)}`}
            title={textTooltip}
            className={cn(
              'flex size-5 items-center justify-center border-l border-line hover:bg-fg/10',
              textClass,
            )}
          >
            <Pencil size={12} aria-hidden />
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-64">
          <div className="space-y-2">
            <Textarea
              aria-label={`Text for area ${String(props.number)}`}
              placeholder={`What should change in area ${String(props.number)}?`}
              value={area.prompt}
              onChange={handleChange}
              onKeyDown={handleKeyDown}
              maxLength={maxLength}
            />
            {!isNil(promptMaxChars) && (
              <div className="text-right text-xxs text-fg-2">
                {area.prompt.length}/{promptMaxChars}
              </div>
            )}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  )
}
