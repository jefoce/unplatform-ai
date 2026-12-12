'use client'

import { forwardRef } from 'react'

import { cn } from '@/lib/cn'

export type TextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement>

/**
 * Multi-line input with the shared field look.
 */
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  function Textarea(props, ref) {
    const { className, ...rest } = props

    return (
      <textarea
        ref={ref}
        {...rest}
        className={cn(
          'min-h-16 w-full cursor-text resize-none rounded-control border border-line glass-control px-3 py-2 text-sm text-fg outline-none select-text placeholder:text-fg-2 disabled:opacity-50 aria-invalid:border-danger/60',
          className,
        )}
      />
    )
  },
)
