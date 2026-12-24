import { blurValueLabel } from '@/features/generator/generate/blur-value'

export function blurLabel(strength: number, focus: number | undefined): string {
  return `Blur ${blurValueLabel(strength, focus)}`
}
