import type { Dict } from '../utility-types'
import type { MlxModelKind } from './mlx-layouts'
import { H3_VIDEO, LTX_VIDEO, type MlxVideoSpec } from './video-specs'

/** What one original model can do, and the settings it runs with. */
export interface MlxModelPreset {
  kind: MlxModelKind

  /** Reference images one run takes, from the engine or the maker. */
  referenceMax: number

  /** How the model expects a reference to be named in the prompt. `{n}` is its number, `{Kind}` what it is. */
  referenceLabel: string

  /** An edit model has nothing to do without one. */
  needsReference: boolean

  /** Largest image its maker documents. Null when no public source gives one. */
  maxPixels: number | null

  /** Both sides are a multiple of this. */
  sideStep: number
  maxSide: number

  /** Longest side divided by the shortest. */
  maxAspect: number

  /** The runner can enlarge its largest image and redraw the detail. */
  canEnlarge: boolean

  /** Accepts LoRAs. */
  hasLoras: boolean

  /** Acts only together with guidance above 1, except in video. */
  hasNegativePrompt: boolean

  /** Can skip a share of the steps. Needs 10 steps or more to matter. */
  hasStepCache: boolean

  /** Other sampling schedules besides the standard one. */
  schedulers: readonly string[]

  /** Set for a video model. */
  video: MlxVideoSpec | null

  /** Default steps. Null when the model has a fixed schedule. */
  steps: number | null

  /** Default guidance. Null for a distilled model, which ignores or refuses it. */
  guidance: number | null
}

const SIDE_1K = 1024 * 1024
const SIDE_2K = 2048 * 2048
const SIDE_4K = 4096 * 4096

const IMAGE: MlxModelPreset = {
  kind: 'image',
  referenceMax: 0,
  referenceLabel: 'image {n}',
  needsReference: false,
  maxPixels: null,
  sideStep: 16,
  maxSide: 8192,
  maxAspect: 16,
  canEnlarge: false,
  hasLoras: true,
  hasNegativePrompt: false,
  hasStepCache: false,
  schedulers: [],
  video: null,
  steps: 4,
  guidance: null,
}

/** 896x1200, the largest of the listed sizes: https://huggingface.co/baidu/ERNIE-Image */
const ERNIE: MlxModelPreset = { ...IMAGE, maxPixels: 896 * 1200 }

/** No maximum found. The model cards need a login. */
const FLUX_1: MlxModelPreset = { ...IMAGE, hasNegativePrompt: true, steps: 25, guidance: 3.5 }

/** "up to 4MP output": https://docs.bfl.ai/flux_2/flux2_overview */
const FLUX_2: MlxModelPreset = {
  ...IMAGE,
  maxPixels: SIDE_2K,
  canEnlarge: true,
  referenceMax: 4,
}

/** "Max resolution: up to 4K": https://docs.bfl.ai/flux_3/flux3_image_klein */
const FLUX_3: MlxModelPreset = { ...IMAGE, maxPixels: SIDE_4K, referenceMax: 10 }

/** "trained up to 1k" for Raw, "1k ~ 2k" for Turbo: https://github.com/krea-ai/krea-2 */
const KREA_2: MlxModelPreset = {
  ...IMAGE,
  hasNegativePrompt: true,
  maxPixels: SIDE_1K,
  guidance: 1,
}

/** "0.25M (512x512) to 4M (2K)": https://github.com/OpenMOSS/MOSS-Image/blob/main/USERGUIDE.md */
const MOSS: MlxModelPreset = {
  ...IMAGE,
  hasNegativePrompt: true,
  hasStepCache: true,
  maxPixels: SIDE_2K,
  steps: 50,
  guidance: 3,
}

/** 1328x1328, the largest of the listed sizes: https://huggingface.co/Qwen/Qwen-Image-2512 */
const QWEN: MlxModelPreset = {
  ...IMAGE,
  hasNegativePrompt: true,
  maxPixels: 1328 * 1328,
  steps: 20,
  guidance: 3.5,
}

/** 2400x1792, the largest of the listed sizes: https://huggingface.co/Qwen/Qwen-Image-2.1-Turbo */
const QWEN_2_1: MlxModelPreset = {
  ...IMAGE,
  maxPixels: 2400 * 1792,
  sideStep: 32,
  canEnlarge: true,
  referenceMax: 10,
  referenceLabel: '<image{n}>',
}

const QWEN_EDIT: MlxModelPreset = {
  ...IMAGE,
  hasNegativePrompt: true,
  referenceMax: 3,
  referenceLabel: 'Picture {n}',
  needsReference: true,
  steps: 20,
  guidance: 2.5,
}

/**
 * Image models scripts/mlx/runner_mflux.py can run, by original model in lower case.
 * A test compares both lists. Steps and guidance are what each mflux 0.25.0 command uses,
 * except FLUX.2 base and Z-Image. Those take the guidance of the example in their README.
 * https://github.com/mflux-community/mflux/blob/v.0.25.0/src/mflux/cli/defaults/defaults.py
 */
export const IMAGE_PRESETS: Readonly<Dict<MlxModelPreset>> = {
  'baidu/ernie-image': { ...ERNIE, steps: 50, guidance: 4, hasNegativePrompt: true },
  'baidu/ernie-image-turbo': { ...ERNIE, steps: 8 },
  'black-forest-labs/flux-3-image-klein': { ...FLUX_3, steps: 16 },
  'black-forest-labs/flux-3-image-klein-base': { ...FLUX_3, steps: 50, guidance: 3.5 },
  'black-forest-labs/flux.1-dev': FLUX_1,
  // "fixed 1MP resolution": https://help.bfl.ai/articles/8531149640-what-are-the-resolution-limits
  'black-forest-labs/flux.1-kontext-dev': {
    ...FLUX_1,
    maxPixels: SIDE_1K,
    referenceMax: 1,
    needsReference: true,
    guidance: 2.5,
  },
  'black-forest-labs/flux.1-krea-dev': FLUX_1,
  'black-forest-labs/flux.1-schnell': IMAGE,
  'black-forest-labs/flux.2-klein-4b': FLUX_2,
  'black-forest-labs/flux.2-klein-9b': FLUX_2,
  'black-forest-labs/flux.2-klein-9b-kv': FLUX_2,
  'black-forest-labs/flux.2-klein-base-4b': { ...FLUX_2, steps: 50, guidance: 1.5 },
  'black-forest-labs/flux.2-klein-base-9b': { ...FLUX_2, steps: 50, guidance: 1.5 },
  // "Supported resolution: 1K": https://huggingface.co/Boogu/Boogu-Image-0.1-Turbo
  'boogu/boogu-image-0.1-turbo': { ...IMAGE, maxPixels: SIDE_1K, hasLoras: false },
  'briaai/fibo': { ...IMAGE, steps: 50, guidance: 5, hasLoras: false, hasNegativePrompt: true },
  // "trained at ... about one megapixel": the FIBO 2 README of mflux.
  'briaai/fibo-2.0-dev': {
    ...IMAGE,
    referenceMax: 5,
    referenceLabel: '<image_{n}>',
    maxPixels: SIDE_1K,
    steps: 50,
    guidance: 5,
    hasNegativePrompt: true,
    hasStepCache: true,
  },
  'briaai/fibo-2.0-edit-turbo': {
    ...IMAGE,
    maxPixels: SIDE_1K,
    referenceMax: 5,
    referenceLabel: '<image_{n}>',
    needsReference: true,
  },
  'briaai/fibo-lite': { ...IMAGE, steps: 8, guidance: 1, hasLoras: false },
  // "between 512^2 and 1536^2 pixels": https://huggingface.co/circlestone-labs/Anima
  'circlestone-labs/anima': {
    ...IMAGE,
    maxPixels: 1536 * 1536,
    steps: 10,
    guidance: 1,
    hasNegativePrompt: true,
  },
  // "1440x1440 base resolution": the Lens template in Comfy-Org/workflow_templates.
  'comfy-org/lens': { ...IMAGE, maxPixels: 1440 * 1440, hasLoras: false },
  // Sides in [256, 2048]: the Ideogram 4 README of mflux.
  'ideogram-ai/ideogram-4-fp8': {
    ...IMAGE,
    maxSide: 2048,
    maxPixels: SIDE_2K,
    steps: 20,
    guidance: 7,
  },
  // "at most 4096 x 4096 pixels in total": the Ideogram 4.6 README of mflux.
  'ideogram-ai/ideogram-4.6-dev': {
    ...IMAGE,
    maxAspect: 6,
    maxPixels: SIDE_4K,
    referenceMax: 4,
    steps: 12,
    hasLoras: false,
  },
  // "2048 x 2048 (recommended)": https://huggingface.co/inclusionAI/Ming-Image-0.1-Design
  'inclusionai/ming-image-0.1-design': {
    ...IMAGE,
    maxPixels: SIDE_2K,
    steps: 12,
    guidance: 1,
    hasLoras: false,
  },
  'krea/krea-2-raw': { ...KREA_2, steps: 25, schedulers: ['er_sde'] },
  'krea/krea-2-turbo': {
    ...KREA_2,
    maxPixels: SIDE_2K,
    canEnlarge: true,
    steps: 8,
    schedulers: ['er_sde'],
  },
  'openmoss-team/moss-image-base': MOSS,
  'openmoss-team/moss-image-sft': MOSS,
  'qwen/qwen-image': QWEN,
  'qwen/qwen-image-2.1': {
    ...QWEN_2_1,
    steps: 40,
    guidance: 1,
    hasNegativePrompt: true,
    hasStepCache: true,
    schedulers: ['viggle_turbo'],
  },
  'qwen/qwen-image-2.1-turbo': { ...QWEN_2_1, steps: 8 },
  'qwen/qwen-image-2512': QWEN,
  'qwen/qwen-image-edit': { ...QWEN_EDIT, referenceMax: 1 },
  'qwen/qwen-image-edit-2509': QWEN_EDIT,
  'qwen/qwen-image-edit-2511': QWEN_EDIT,
  // "native 4K generation": https://huggingface.co/sensenova/SenseNova-U1.5-8B-MoT
  'sensenova/sensenova-u1.5-8b-mot': {
    ...IMAGE,
    sideStep: 32,
    maxPixels: SIDE_4K,
    steps: 50,
    guidance: 4,
    hasNegativePrompt: true,
  },
  // "about one megapixel": https://huggingface.co/speridlabs/iris-3b
  'speridlabs/iris-3b': { ...IMAGE, maxPixels: SIDE_1K },
  // "512x512 to 2048x2048": https://huggingface.co/Tongyi-MAI/Z-Image
  'tongyi-mai/z-image': {
    ...IMAGE,
    maxPixels: SIDE_2K,
    canEnlarge: true,
    hasNegativePrompt: true,
    steps: 50,
    guidance: 4,
  },
  'tongyi-mai/z-image-turbo': { ...IMAGE, steps: 9 },
}

/**
 * Video models with a runner. The distilled pipeline runs a fixed list of steps, up to 1088x1920.
 * LTX-2.5 reaches 3840x2176 only in the DFR pipeline, which needs extra files.
 * https://github.com/Lightricks/LTX-2/blob/main/packages/ltx-pipelines/docs/pipelines.md
 */
export const VIDEO_PRESETS: Readonly<Dict<MlxModelPreset>> = {
  'lightricks/ltx-2.5': {
    ...IMAGE,
    sideStep: 64,
    kind: 'video',
    maxPixels: 1920 * 1088,
    hasNegativePrompt: true,
    referenceLabel: '{Kind} {n}',
    video: LTX_VIDEO,
    steps: null,
  },
  // Sizes, 5 to 15 seconds and 50 steps: https://github.com/lpalbou/mlx-gen/blob/v0.41.1/docs/minimax-h3.md
  'minimaxai/minimax-h3': {
    ...IMAGE,
    kind: 'video',
    sideStep: 32,
    maxPixels: 1344 * 768,
    maxAspect: 4,
    // The runner names them, because the sound of a video takes a sound number too.
    referenceLabel: '@{Kind} {n}',
    video: H3_VIDEO,
    steps: 50,
  },
}
