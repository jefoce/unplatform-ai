'use client'

/**
 * Glass layer behind the bar content, clipped to the liquid outline by LiquidGenerate.
 */
export function LiquidBackdrop() {
  return (
    <div
      aria-hidden
      data-liquid-backdrop
      className="pointer-events-none absolute inset-0 -z-10 rounded-[inherit] glass-control [--glass-control-edge:0_0_transparent] [--glass-control-rim:0_0_transparent]"
    />
  )
}
