'use client'

import { useState } from 'react'
import { Type } from 'lucide-react'

import type { TitleStyle } from '@/core/editor/title-styles'
import { cn } from '@/lib/cn'
import { Button } from '@/ui/Button'
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/Popover'
import { Spinner } from '@/ui/Spinner'

import { CaptionMaker } from './captions/CaptionMaker'
import { GROUP_BUTTON_CLASSES, SECTION_TITLE_CLASSES } from './editor-classes'
import { useLocalJob } from './local-models/local-job'
import { addTitle } from './new-items'
import { TitleStyles } from './panel/TitleStyles'
import { showTitle } from './title/title-commands'

/** Everything that adds text: ready titles, and captions made from speech. */
export function TextMenu() {
  const [isOpen, setIsOpen] = useState(false)

  // Captions go on while the menu is closed, so its button shows how far they are.
  const isListening = useLocalJob((state) => {
    return state.kind === 'captions'
  })

  const percent = useLocalJob((state) => {
    return Math.round(state.percent)
  })

  const label = isListening ? `Text, captions ${percent}%` : 'Text and captions'

  const handleClose = () => {
    setIsOpen(false)
  }

  const handleAdd = (style: TitleStyle) => {
    addTitle(style)
    showTitle()
    handleClose()
  }

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild>
        <Button
          size="sm"
          variant="ghost"
          data-text-menu
          aria-label={label}
          title={label}
          className={cn(GROUP_BUTTON_CLASSES, 'ui-press', isListening && 'w-auto gap-1.5 px-2')}
        >
          {!isListening && <Type size={15} aria-hidden />}
          {isListening && (
            <>
              <Spinner size={13} />
              <span className="tabular-nums">{percent}%</span>
            </>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="flex w-80 flex-col gap-3 p-3">
        <div className="flex flex-col gap-1.5">
          <h3 className={SECTION_TITLE_CLASSES}>Add a title</h3>
          <TitleStyles isCompact onPick={handleAdd} />
        </div>
        <CaptionMaker onDone={handleClose} />
      </PopoverContent>
    </Popover>
  )
}
