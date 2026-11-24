import type { MaskShapePreview } from './mask-shape'

interface MaskShapeOutlineProps {
  preview: MaskShapePreview
  width: number
  height: number
}

/**
 * Shape drag outline in image pixels, above the mask canvas.
 */
export function MaskShapeOutline(props: MaskShapeOutlineProps) {
  const { preview, width, height } = props
  const { box } = preview

  return (
    <svg
      data-mask-shape-preview
      aria-hidden
      className="pointer-events-none absolute inset-0 size-full"
      viewBox={`0 0 ${width} ${height}`}
    >
      {preview.kind === 'circle' && (
        <ellipse
          cx={box.x + box.width / 2}
          cy={box.y + box.height / 2}
          rx={box.width / 2}
          ry={box.height / 2}
          fill="var(--color-accent)"
          fillOpacity={0.12}
          stroke="var(--color-accent)"
          strokeOpacity={0.9}
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
        />
      )}
      {preview.kind === 'rectangle' && (
        <rect
          x={box.x}
          y={box.y}
          width={box.width}
          height={box.height}
          fill="var(--color-accent)"
          fillOpacity={0.12}
          stroke="var(--color-accent)"
          strokeOpacity={0.9}
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
        />
      )}
    </svg>
  )
}
