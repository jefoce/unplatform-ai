import 'server-only'

import { isNil } from 'lodash-es'

import type {
  MaskCompositeDof,
  MaskCompositeRepair,
  MaskCompositeReport,
  MaskLightState,
  MaskToneState,
} from '@/core/mask/composite-report'

import type { ModelAlignment } from './align-config'

interface NaturalMaskReportParams {
  isGuide: boolean
  alignment?: ModelAlignment
  dof: MaskCompositeDof
  tone: MaskToneState
  light?: MaskLightState
  repair: MaskCompositeRepair | undefined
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
  const { isGuide, alignment, dof, tone, light, repair } = params
  const color = isGuide ? 'matched' : 'none'

  const report: MaskCompositeReport = {
    blending: 'natural',
    edge: 'feather',
    blend: 'border',
    color,
    seam: 'structure',
    dof,
    tone,
    repair,
  }

  if (!isNil(light)) {
    report.light = light
  }

  if (isNil(alignment)) {
    return report
  }

  return {
    ...report,
    align: { shiftX: alignment.shiftX, shiftY: alignment.shiftY, scale: alignment.scale },
  }
}
