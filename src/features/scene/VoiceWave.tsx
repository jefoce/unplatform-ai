'use client'

interface VoiceWaveProps {
  peaks: readonly number[]
}

/** One bar per slice, drawn as a single shape so a long file stays cheap to drag. */
export function VoiceWave(props: VoiceWaveProps) {
  const { peaks } = props

  const bars = peaks.map((peak, index) => {
    const height = Math.max(0.06, peak * 0.86)

    return `M${String(index)} ${String(0.5 - height / 2)}h0.6v${String(height)}h-0.6z`
  })

  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${String(Math.max(1, peaks.length))} 1`}
      preserveAspectRatio="none"
      className="pointer-events-none block size-full fill-current"
    >
      <path d={bars.join('')} />
    </svg>
  )
}
