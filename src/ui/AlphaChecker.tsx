'use client'

import type { CSSProperties, ReactNode } from 'react'

import { cn } from '@/lib/cn'

const CHECKER_STYLE = {
  backgroundImage:
    'repeating-conic-gradient(var(--color-surface-2) 0% 25%, var(--color-page-2) 0% 50%)',
  backgroundSize: '16px 16px',
} satisfies CSSProperties

interface AlphaCheckerProps {
  className?: string
  as?: 'div' | 'span'
  children: ReactNode
}

/**
 * Transparent-grid backdrop for media that may carry an alpha channel.
 */
export function AlphaChecker(props: AlphaCheckerProps) {
  const Tag = props.as ?? 'div'

  return (
    <Tag className={cn('relative overflow-hidden', props.className)}>
      <span
        aria-hidden
        data-alpha-checker
        className="pointer-events-none absolute inset-0"
        style={CHECKER_STYLE}
      />
      {props.children}
    </Tag>
  )
}
