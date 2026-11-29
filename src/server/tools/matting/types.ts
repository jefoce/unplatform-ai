import 'server-only'

import type { PixelSize } from '@/core/media/geometry'
import type { MattingFit, MattingKernel } from '@/core/models/model-types'
import type { PixelBuffer } from '@/core/tools/tiling/seam'
import type { ToolEdgeMode } from '@/core/tools/tool-inputs'

import type { ContentRect } from './letterbox'
import type { RunMaskParams } from './run-params'

export interface MattingMask {
  width: number
  height: number
  data: Float32Array
}

export interface MattingModelInfo extends PixelSize {
  epUsed: string
  fit: MattingFit
  kernel: MattingKernel
}

export interface RunGreenBatchParams {
  originals: PixelBuffer[]
  inputs: PixelBuffer[]
  model: MattingModelInfo
  contents: (ContentRect | null)[]
  edge: ToolEdgeMode
  signal?: AbortSignal
}

export interface MattingExecutor {
  modelInfo(): Promise<MattingModelInfo>
  runMask(input: PixelBuffer, params?: RunMaskParams): Promise<MattingMask>
  runMaskBatch(inputs: PixelBuffer[], params?: RunMaskParams): Promise<MattingMask[]>
  runGreenBatch?(params: RunGreenBatchParams): Promise<Buffer[]>
}
