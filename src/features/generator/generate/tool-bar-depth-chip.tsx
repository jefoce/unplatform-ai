'use client'

import { Contrast, Layers } from 'lucide-react'
import type { ReactNode } from 'react'

import {
  DEPTH_MAP_DETAIL_LABELS,
  DEPTH_MAP_DETAILS,
  type DepthMapDetail,
  DepthMapToolInputSchema,
} from '@/core/tools/depth-map'
import type { ToolInputs } from '@/core/tools/tool-inputs'
import { OptionPopover } from '@/ui/OptionPopover'

const DEPTH_INVERT_VALUES = ['bright', 'dark'] as const
const DEPTH_INVERT_LABELS = { bright: 'Near bright', dark: 'Near dark' } as const

const DEPTH_DETAIL_TEXT: Record<DepthMapDetail, string> = {
  standard: 'Faster, fewer depth steps.',
  high: 'Larger input side, finer depth.',
}

export interface DepthChipHandlers {
  onDetail: (value: string) => void
  onDepthInvert: (value: string) => void
}

/**
 * Bar handlers for the two depth inputs, patched through the shared body.
 */
export function depthChipHandlers(
  patch: (value: Record<string, unknown>) => void,
): DepthChipHandlers {
  const onDetail = (value: string): void => {
    patch({ detail: value })
  }

  const onDepthInvert = (value: string): void => {
    patch({ invert: value === 'dark' })
  }

  return { onDetail, onDepthInvert }
}

interface DepthChipSelectors {
  onDetail: (value: string) => void
  onDepthInvert: (value: string) => void
}

function depthDetail(value: DepthMapDetail): string {
  return DEPTH_DETAIL_TEXT[value]
}

export function depthChip(inputs: ToolInputs, selectors: DepthChipSelectors): ReactNode {
  const parsed = DepthMapToolInputSchema.safeParse(inputs)
  const detail = parsed.success ? parsed.data.detail : 'standard'
  const isInvert = parsed.success ? parsed.data.invert : false
  const invertValue = isInvert ? 'dark' : 'bright'

  return (
    <>
      <OptionPopover
        label="Detail"
        options={DEPTH_MAP_DETAILS}
        labels={DEPTH_MAP_DETAIL_LABELS}
        value={detail}
        onValueChange={selectors.onDetail}
        icon={<Layers size={14} aria-hidden />}
        optionDetail={depthDetail}
      />
      <OptionPopover
        label="Depth"
        options={DEPTH_INVERT_VALUES}
        labels={DEPTH_INVERT_LABELS}
        value={invertValue}
        onValueChange={selectors.onDepthInvert}
        icon={<Contrast size={14} aria-hidden />}
      />
    </>
  )
}
