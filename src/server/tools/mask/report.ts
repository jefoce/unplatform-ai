import 'server-only'

import { isNil } from 'lodash-es'

import type {
  MaskCompositeDof,
  MaskCompositeReport,
  MaskToneState,
} from '@/core/mask/composite-report'

import type { ModelAlignment } from './align-config'

interface NaturalMaskReportParams {
  isGuide: boolean
  alignment?: ModelAlignment
  dof: MaskCompositeDof
  tone: MaskToneState
}

export function simpleMaskReport(isGuide: boolean): MaskCompositeReport {
  const color = isGuide ? 'matched' : 'none'

  return {
    blending: 'simple',
    edge: 'feather',
    blend: 'feather',
    color,
    seam: 'skipped',
    seamReason: 'simple mode',
  }
}

export function naturalMaskReport(params: NaturalMaskReportParams): MaskCompositeReport {
  const { isGuide, alignment, dof, tone } = params
  const color = isGuide ? 'matched' : 'none'

  const report: MaskCompositeReport = {
    blending: 'natural',
    edge: 'feather',
    blend: 'border',
    color,
    seam: 'structure',
    dof,
    tone,
  }

  if (isNil(alignment)) {
    return report
  }

  return {
    ...report,
    align: { shiftX: alignment.shiftX, shiftY: alignment.shiftY, scale: alignment.scale },
  }
}
