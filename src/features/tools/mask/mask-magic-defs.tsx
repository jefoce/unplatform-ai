interface MaskMagicDefsProps {
  gradientId: string
  blurId: string
}

/**
 * Gradient and blur filter the outline strokes share.
 */
export function MaskMagicDefs(props: MaskMagicDefsProps) {
  const { gradientId, blurId } = props

  return (
    <defs>
      <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="var(--color-magic-hi)" />
        <stop offset="33%" stopColor="var(--color-accent-hi)" />
        <stop offset="66%" stopColor="var(--color-magic-low)" />
        <stop offset="100%" stopColor="var(--color-accent)" />
      </linearGradient>
      <filter id={blurId}>
        <feGaussianBlur stdDeviation="6" />
      </filter>
    </defs>
  )
}
