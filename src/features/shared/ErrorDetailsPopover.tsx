'use client'

import { Copy } from 'lucide-react'

import type { FriendlyError } from '@/core/provider-errors/types'
import { cn } from '@/lib/cn'
import { copyText } from '@/lib/notify'
import { Button } from '@/ui/Button'
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/Popover'

interface ErrorDetailsPopoverProps {
  error: FriendlyError
  className?: string
}

/** Details trigger with the raw provider text and a copy action. */
export function ErrorDetailsPopover(props: ErrorDetailsPopoverProps) {
  const { error, className } = props

  const handleCopy = async () => {
    await copyText(error.raw, 'Details copied')
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          size="sm"
          variant="ghost"
          className={cn('text-fg-2 hover:bg-hover hover:text-fg', className)}
        >
          Details
        </Button>
      </PopoverTrigger>
      <PopoverContent side="top" align="end" className="w-80 cursor-text space-y-2 select-text">
        <pre className="max-h-60 overflow-auto rounded-control bg-backdrop/40 p-2 font-mono text-xs wrap-break-word whitespace-pre-wrap text-fg-2">
          {error.raw}
        </pre>
        <div className="flex justify-end">
          <Button
            size="sm"
            variant="secondary"
            className="h-7 rounded-control px-2 text-xxs"
            onClick={handleCopy}
          >
            <Copy size={12} aria-hidden />
            Copy
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
