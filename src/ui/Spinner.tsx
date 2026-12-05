import { cn } from '@/lib/cn'

const TONE_CLASSES = {
  accent: 'border-t-accent',
  muted: 'border-t-fg-2',
  disabled: 'border-t-accent-disabled-fg',
  onAccent: 'border-on-accent/20 border-t-on-accent',
} as const

export type SpinnerTone = keyof typeof TONE_CLASSES

interface SpinnerProps {
  size?: number
  className?: string
  tone?: SpinnerTone
}

/** Small rotating loading indicator. */
export function Spinner(props: SpinnerProps) {
  const { size = 18, className, tone = 'accent' } = props

  return (
    <span
      role="status"
      aria-label="Loading"
      style={{ width: size, height: size }}
      className={cn(
        'inline-block shrink-0 animate-spin rounded-full border-2 border-line-strong',
        TONE_CLASSES[tone],
        className,
      )}
    />
  )
}
