import 'server-only'

import { isNil } from 'lodash-es'

import type { ToolSegmentResult } from '@/core/api/tools'
import type { ToolSource } from '@/core/schemas/tool-record'
import type { SegmentToolInput } from '@/core/tools/tool-inputs'

import { HttpError } from '../errors'
import { globalState } from '../global-state'

export interface ToolSegmentParams {
  source: ToolSource
  inputs: SegmentToolInput
  signal: AbortSignal
}

export type ToolSegmenter = (params: ToolSegmentParams) => Promise<ToolSegmentResult>

interface SegmenterState {
  segmenter: ToolSegmenter | null
}

const state = globalState<SegmenterState>('toolSegmenter', () => {
  return { segmenter: null }
})

/**
 * Later items register the built-in SAM decoder here.
 */
export function registerToolSegmenter(segmenter: ToolSegmenter | null): void {
  state.segmenter = segmenter
}

export async function runToolSegmenter(params: ToolSegmentParams): Promise<ToolSegmentResult> {
  if (isNil(state.segmenter)) {
    throw new HttpError(501, 'Click segmentation is not available yet')
  }

  return state.segmenter(params)
}
