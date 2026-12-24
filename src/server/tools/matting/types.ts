import 'server-only'

import type { PixelSize } from '@/core/media/geometry'
import type { MattingFit, MattingKernel } from '@/core/models/model-constants'
import type { PixelBuffer } from '@/core/tools/tiling/pixel-buffer'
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

export interface MattingImageJob {
  source: string
  edge: ToolEdgeMode
  model: MattingModelInfo
  maxImagePixels: number
  signal?: AbortSignal
}

export interface MattingImageJobReply {
  data: ArrayBuffer
  mask: ArrayBuffer
  width: number
  height: number
  epUsed?: string
}

export interface MattingExecutor {
  modelInfo(): Promise<MattingModelInfo>
  runMask(input: PixelBuffer, params?: RunMaskParams): Promise<MattingMask>
  runMaskBatch(inputs: PixelBuffer[], params?: RunMaskParams): Promise<MattingMask[]>
  runGreenBatch?(params: RunGreenBatchParams): Promise<Buffer[]>
  runImageJob?(job: MattingImageJob): Promise<MattingImageJobReply>
}
