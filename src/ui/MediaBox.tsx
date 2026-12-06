import type { CSSProperties, ReactNode } from 'react'

interface MediaBoxProps {
  aspect: number
  children: ReactNode

  /**
   * Content painted in the same box as the media, above it.
   */
  overlay?: ReactNode

  /**
   * Hides the media while an opaque overlay covers the box.
   */
  isContentHidden?: boolean
}

const HIDDEN_CONTENT_STYLE: CSSProperties = { visibility: 'hidden' }

/**
 * Box sized from a media aspect, so the stage backdrop shows around it.
 * Container units fit it to the stage in both directions.
 * @public
 */
export function MediaBox(props: MediaBoxProps) {
  const { aspect, children, overlay, isContentHidden = false } = props

  const style = {
    aspectRatio: aspect,
    width: `min(100cqw, calc(100cqh * ${aspect}))`,
    height: 'auto',
  }

  const contentStyle = isContentHidden ? HIDDEN_CONTENT_STYLE : undefined

  return (
    <div
      data-media-box
      style={style}
      className="relative max-h-full max-w-full overflow-hidden rounded-card"
    >
      <div data-media-content className="relative size-full" style={contentStyle}>
        {children}
      </div>
      {overlay}
    </div>
  )
}
