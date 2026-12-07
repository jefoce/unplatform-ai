import type { UpscaleTargetState } from '@/core/edits/tool-availability'

export const UPSCALE_VALUES = ['2', '4'] as const
export const UPSCALE_LABELS = { '2': '2x', '4': '4x' } as const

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
