import 'server-only'

import { isNil, omit } from 'lodash-es'

import type { MlxInstalledModel, MlxLoadBits } from '@/core/mlx/installed-model'
import type { LoraRole } from '@/core/mlx/lora-roles'
import { decoderOf } from '@/core/mlx/memory'
import { type MlxRunChoice, runSettingsOf, runSigmasOf } from '@/core/mlx/model-variant'
import type { MlxRunSettings } from '@/core/mlx/run-settings'
import { type MlxDraft, runDraftOf, sizedAddOnsOf } from '@/core/mlx/two-sizes'

import { MLX_WORK_DIR } from './engine'
import { modelFilePath, modelFilesDir } from './installed-models'
import { type MlxRun, runShapeOf } from './memory-guard'

/** A picture, video or sound the prompt names, in the order the user gave them. */
export interface MlxReference {
  kind: 'image' | 'video' | 'audio'
  path: string
}

export interface MlxRunRequest extends MlxRun {
  jobId: string
  prompt: string
  seed: number
  choice: MlxRunChoice
  settings: MlxRunSettings
  images: readonly string[]
  endImage: string | null
  audio: string | null
  references: readonly MlxReference[]
  output: string
}

interface WorkerLora {
  path: string
  scale: number

  /** Video only: made for the first pass, so the refine pass runs without it. */
  isFirstPass: boolean

  /** Set for an add-on the runner uses in its own way. */
  role: LoraRole | null
  isRenoised: boolean

  /** Lowest noise level it works at. The engine switches it off below. */
  minSigma: number | null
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
interface MlxGenerateMessage extends Omit<MlxRunSettings, 'addOns' | 'isTwoSize'> {
  type: 'generate'
  id: string

  /** Noise levels to use instead of the model's own. */
  sigmas: readonly number[] | null

  /** Small size of the first steps. Null draws all steps at full size. */
  draft: MlxDraft | null
  prompt: string
  width: number
  height: number
  seed: number
  enlarge: boolean
  seconds: number | null
  images: readonly string[]
  endImage: string | null
  audio: string | null
  references: readonly MlxReference[]
  output: string
}

/** What the worker loads. A run that needs something else starts a new worker. */
export function loadMessageOf(run: MlxRun): MlxLoadMessage {
  const { model, choice } = run
  const addOns = sizedAddOnsOf({ ...run, settings: runSettingsOf(model, choice) })

  return {
    type: 'load',
    path: modelFilesDir(model.id),
    base: model.base,
    bits: model.loadBits,
    stream: runShapeOf(run).isStreamed,
    workDir: MLX_WORK_DIR,
    loras: [
      ...addOns.map((addOn) => {
        return workerLoraOf(addOn, { scale: addOn.lora?.scale ?? 1, isFirstPass: false })
      }),
      ...choice.loras.map((lora) => {
        const isFirstPass = model.kind === 'video' && !isNil(lora.model.lora?.sigmas)

        return workerLoraOf(lora.model, { scale: lora.scale, isFirstPass })
      }),
    ],
  }
}

type LoraUse = Pick<WorkerLora, 'scale' | 'isFirstPass'>

function workerLoraOf(model: MlxInstalledModel, use: LoraUse): WorkerLora {
  const [file] = model.files

  return {
    ...use,
    path: modelFilePath(model.id, file?.path ?? ''),
    role: model.lora?.role ?? null,
    isRenoised: model.lora?.isRenoised === true,
    minSigma: model.lora?.minSigma ?? null,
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
    ...omit(settings, ['addOns', 'isTwoSize']),
    sigmas: runSigmasOf(params.choice, settings.steps),
    draft: runDraftOf(params),
    decoder: decoderOf(shape),
    enlarge: shape.isEnlarged,
    seconds: params.seconds,
    images: params.images,
    endImage: params.endImage,
    audio: params.audio,
    references: params.references,
    output: params.output,
  }
}
