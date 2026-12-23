import 'server-only'

import { isNil } from 'lodash-es'

import type { MlxLoadBits } from '@/core/mlx/installed-model'
import { decoderOf } from '@/core/mlx/memory'
import { type MlxRunChoice, runSigmasOf } from '@/core/mlx/model-variant'
import type { MlxRunSettings } from '@/core/mlx/run-settings'

import { MLX_WORK_DIR } from './engine'
import { modelFilePath, modelFilesDir } from './installed-models'
import { type MlxRun, runShapeOf } from './memory-guard'

export interface MlxRunRequest extends MlxRun {
  jobId: string
  prompt: string
  seed: number
  choice: MlxRunChoice
  settings: MlxRunSettings
  images: readonly string[]
  endImage: string | null
  audio: string | null
  output: string
}

interface WorkerLora {
  path: string
  scale: number

  /** Video only: made for the first pass, so the refine pass runs without it. */
  isFirstPass: boolean
}

interface MlxLoadMessage {
  type: 'load'
  path: string
  base: string
  bits: MlxLoadBits | null

  /** Read the blocks from disk at every step. Only for MiniMax-H3. */
  stream: boolean
  loras: WorkerLora[]

  /** Folder for renamed copies of LoRAs. */
  workDir: string
}

/** Every setting is there. Null means the runner leaves it to the library. */
interface MlxGenerateMessage extends MlxRunSettings {
  type: 'generate'
  id: string

  /** Noise levels to use instead of the model's own. */
  sigmas: readonly number[] | null
  prompt: string
  width: number
  height: number
  seed: number
  enlarge: boolean
  seconds: number | null
  images: readonly string[]
  endImage: string | null
  audio: string | null
  output: string
}

/** What the worker loads. A run that needs something else starts a new worker. */
export function loadMessageOf(run: MlxRun): MlxLoadMessage {
  const { model, choice } = run

  return {
    type: 'load',
    path: modelFilesDir(model.id),
    base: model.base,
    bits: model.loadBits,
    stream: runShapeOf(run).isStreamed,
    workDir: MLX_WORK_DIR,
    loras: choice.loras.map((lora) => {
      const [file] = lora.model.files

      return {
        path: modelFilePath(lora.model.id, file?.path ?? ''),
        scale: lora.scale,
        isFirstPass: model.kind === 'video' && !isNil(lora.model.lora?.sigmas),
      }
    }),
  }
}

export function generateMessageOf(params: MlxRunRequest): MlxGenerateMessage {
  const { settings } = params
  const shape = runShapeOf(params)

  return {
    type: 'generate',
    id: params.jobId,
    prompt: params.prompt,
    width: params.width,
    height: params.height,
    seed: params.seed,
    ...settings,
    sigmas: runSigmasOf(params.choice, settings.steps),
    decoder: decoderOf(shape),
    enlarge: shape.isEnlarged,
    seconds: params.seconds,
    images: params.images,
    endImage: params.endImage,
    audio: params.audio,
    output: params.output,
  }
}
