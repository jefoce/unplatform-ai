'use client'

import { maskCompositeDetailLine, type MaskCompositeReport } from '@/core/mask/composite-report'

interface MaskCompositeDetailProps {
  report: MaskCompositeReport
}

/**
 * One subtle line under the mask result badges naming the blend steps.
 */
export function MaskCompositeDetail(props: MaskCompositeDetailProps) {
  const { report } = props

  return (
    <p data-mask-composite-detail="" className="text-xxs text-fg-3">
      {maskCompositeDetailLine(report)}
    </p>
  )
}
