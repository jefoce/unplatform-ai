import type { StageLines } from '@/core/editor/stage-snap'

interface GuideLinesProps {
  lines: StageLines
}

/** Accent lines across the frame around it, where something sticks. */
export function GuideLines(props: GuideLinesProps) {
  const { lines } = props

  return (
    <>
      {lines.x.map((place) => {
        return (
          <span
            key={`x${place}`}
            data-guide="x"
            className="pointer-events-none absolute inset-y-0 z-10 w-px -translate-x-1/2 bg-accent"
            style={{ left: `${place * 100}%` }}
          />
        )
      })}
      {lines.y.map((place) => {
        return (
          <span
            key={`y${place}`}
            data-guide="y"
            className="pointer-events-none absolute inset-x-0 z-10 h-px -translate-y-1/2 bg-accent"
            style={{ top: `${place * 100}%` }}
          />
        )
      })}
    </>
  )
}
