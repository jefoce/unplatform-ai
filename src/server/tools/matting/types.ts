import 'server-only'

import type { PixelSize } from '@/core/media/geometry'
import type { MattingFit, MattingKernel } from '@/core/models/model-types'
import type { PixelBuffer } from '@/core/tools/tiling/seam'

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

export interface MattingExecutor {
  modelInfo(): Promise<MattingModelInfo>
  runMask(input: PixelBuffer, params?: RunMaskParams): Promise<MattingMask>
  runMaskBatch(inputs: PixelBuffer[], params?: RunMaskParams): Promise<MattingMask[]>
}
