import type { UpscaleTargetState } from '@/core/edits/tool-availability'

export function upscaleTargetOf(
  targets: readonly UpscaleTargetState[],
  value: string,
): UpscaleTargetState | null {
  return (
    targets.find((target) => {
      return String(target.scale) === value
    }) ?? null
  )
}
