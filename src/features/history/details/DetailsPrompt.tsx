'use client'

import { useEffect, useRef, useState } from 'react'
import { isNil } from 'lodash-es'
import { Copy } from 'lucide-react'

import type { MediaKindCounts } from '@/core/media/media-types'
import type { RefSlot } from '@/core/prompt-tokens'
import type { InputSnapshot } from '@/core/schemas/generation-record'
import { cn } from '@/lib/cn'
import { copyText } from '@/lib/notify'

import { PromptText } from './PromptText'

interface DetailsPromptProps {
  plain: string
  counts: MediaKindCounts
  slots: Map<string, RefSlot>
  snapshot: InputSnapshot

  /**
   * Caps the prompt and offers Show more on a list row.
   */
  isClamped?: boolean
}

/**
 * Prompt block with its copy button, shared by video and image records.
 */
export function DetailsPrompt(props: DetailsPromptProps) {
  const { plain, counts, slots, snapshot, isClamped = false } = props
  const [isExpanded, setIsExpanded] = useState(false)
  const [isOverflowing, setIsOverflowing] = useState(false)
  const textRef = useRef<HTMLParagraphElement>(null)
  const hasClamp = isClamped && !isExpanded
  const toggleLabel = isExpanded ? 'Show less' : 'Show more'

  useEffect(() => {
    const node = textRef.current

    if (!hasClamp || isNil(node)) {
      return
    }

    const measure = () => {
      setIsOverflowing(node.scrollHeight - node.clientHeight > 1)
    }

    measure()

    let observer: ResizeObserver | null = null

    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(measure)
      observer.observe(node)
    }

    return () => {
      observer?.disconnect()
    }
  }, [plain, hasClamp])

  const handleCopyPrompt = () => {
    return void copyText(plain, 'Prompt copied')
  }

  const handleToggleExpanded = () => {
    setIsExpanded((isExpandedNow) => {
      return !isExpandedNow
    })
  }

  return (
    <div className="flex shrink-0 flex-col">
      <div className="flex h-6 items-center justify-between">
        <span className="text-xs/4.5 text-fg-2">Prompt</span>
        <button
          type="button"
          aria-label="Copy prompt"
          onClick={handleCopyPrompt}
          className="inline-flex size-6 items-center justify-center rounded-md text-fg-2 transition hover:bg-hover hover:text-fg"
        >
          <Copy size={13} aria-hidden />
        </button>
      </div>
      {plain === '' && <p className="pt-1 text-sm text-fg-2">No prompt</p>}
      {plain !== '' && (
        <div
          data-details-prompt-box=""
          className={cn('pt-1', !isClamped && 'max-h-40 min-h-0 overflow-y-auto')}
        >
          <p
            ref={textRef}
            data-details-prompt=""
            className={cn(
              'text-sm whitespace-pre-wrap text-fg-2',
              hasClamp && 'max-h-40 overflow-hidden',
            )}
          >
            <PromptText prompt={plain} counts={counts} slots={slots} snapshot={snapshot} />
          </p>
        </div>
      )}
      {isClamped && isOverflowing && (
        <button
          type="button"
          onClick={handleToggleExpanded}
          aria-expanded={isExpanded}
          className="mt-1 self-start text-xs font-semibold text-fg-2 transition hover:text-fg"
        >
          {toggleLabel}
        </button>
      )}
    </div>
  )
}
