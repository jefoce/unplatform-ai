export const MLX_MODEL_KINDS = ['image', 'video', 'audio'] as const

export type MlxModelKind = (typeof MLX_MODEL_KINDS)[number]

export const MLX_RUNTIMES = ['mflux', 'ltx-2-mlx', 'mlx-audio'] as const

export type MlxRuntime = (typeof MLX_RUNTIMES)[number]

export const LTX_LAYOUT_ID = 'ltx-2.3'

/** Files of one part. One matching path is enough. */
interface MlxPartRule {
  part: string
  path: RegExp
}

/** Tensor whose first axis tells apart model sizes with the same names. */
interface MlxWidthRule {
  tensor: string
  widths: readonly number[]
}

/** A second repo the runtime loads beside the model, pinned like the model. */
export interface MlxCompanion {
  repoId: string
  revision: string
  bytes: number
}

export interface MlxLayout {
  id: string
  title: string
  kind: MlxModelKind

  /** Python package that loads it. */
  runtime: MlxRuntime

  /** `model_type` in the root config.json, or null for repos without one. */
  modelType: string | null
  parts: readonly MlxPartRule[]

  /** Names that must all be in the transformer headers. They pick the layout when `modelType` is null. */
  tensors: readonly string[]
  width?: MlxWidthRule
  companion?: MlxCompanion

  /** Restricted license of the original model. Re-uploads sometimes claim a free one. */
  sourceLicense?: string

  /** Encoder and transformer load one after the other, so only the larger one counts. */
  isStaged: boolean
}

const MFLUX_PARTS: readonly MlxPartRule[] = [
  { part: 'transformer', path: /^transformer\/\d+\.safetensors$/ },
  { part: 'text encoder', path: /^text_encoder\/\d+\.safetensors$/ },
  { part: 'VAE', path: /^vae\/\d+\.safetensors$/ },
]

const TOKENIZER: MlxPartRule = { part: 'tokenizer', path: /^tokenizer\/tokenizer\.json$/ }

/**
 * Layouts the engine's Python packages load, read from their weight definitions on 2026-12-22.
 * https://github.com/mflux-community/mflux/tree/v.0.25.0/src/mflux/models
 * https://github.com/dgrauet/ltx-2-mlx/tree/v0.19.0/packages/ltx-pipelines-mlx
 * A new layout is a new row here, checked against the pinned package version.
 */
export const MLX_LAYOUTS: readonly MlxLayout[] = [
  {
    id: 'flux2-klein',
    title: 'FLUX.2 klein',
    kind: 'image',
    runtime: 'mflux',
    modelType: null,
    parts: [...MFLUX_PARTS, TOKENIZER],
    tensors: [
      'double_stream_modulation_img.linear.weight',
      'single_stream_modulation.linear.weight',
    ],
    // 4B and 9B. The larger dev model has another text encoder.
    width: { tensor: 'x_embedder.weight', widths: [3072, 4096] },
    isStaged: false,
  },
  {
    id: 'z-image',
    title: 'Z-Image',
    kind: 'image',
    runtime: 'mflux',
    modelType: null,
    parts: [...MFLUX_PARTS, TOKENIZER],
    tensors: ['all_final_layer.2-1.linear.weight', 'x_pad_token'],
    isStaged: false,
  },
  {
    id: 'qwen-image-2.1',
    title: 'Qwen-Image-2.1',
    kind: 'image',
    runtime: 'mflux',
    modelType: null,
    parts: [...MFLUX_PARTS, { part: 'tokenizer', path: /^processor\/tokenizer\.json$/ }],
    tensors: ['modulation.layers.1.weight', 'txt_in.in_layer.weight'],
    sourceLicense: 'qwen-research',
    isStaged: false,
  },
  {
    id: 'qwen-image',
    title: 'Qwen-Image',
    kind: 'image',
    runtime: 'mflux',
    modelType: null,
    parts: [...MFLUX_PARTS, TOKENIZER],
    tensors: ['txt_norm.weight', 'txt_in.weight', 'img_in.weight'],
    isStaged: false,
  },
  {
    id: 'krea-2',
    title: 'Krea 2',
    kind: 'image',
    runtime: 'mflux',
    modelType: null,
    parts: [
      // mflux saves this transformer at the repo root.
      { part: 'transformer', path: /^\d+\.safetensors$/ },
      { part: 'text encoder', path: /^text_encoder\/\d+\.safetensors$/ },
      { part: 'VAE', path: /^vae\/\d+\.safetensors$/ },
      TOKENIZER,
    ],
    tensors: ['blocks.0.attn.wk.weight', 'txtmlp.linear_out.weight'],
    sourceLicense: 'krea-2-community-license',
    isStaged: false,
  },
  {
    id: LTX_LAYOUT_ID,
    title: 'LTX-2.3',
    kind: 'video',
    runtime: 'ltx-2-mlx',
    modelType: 'AudioVideo',
    parts: [
      { part: 'distilled transformer', path: /^transformer-distilled(?:-[\d.]+)?\.safetensors$/ },
      { part: 'connector', path: /^connector\.safetensors$/ },
      { part: 'VAE decoder', path: /^vae_decoder\.safetensors$/ },
      { part: 'VAE encoder', path: /^vae_encoder\.safetensors$/ },
      { part: 'audio VAE', path: /^audio_vae\.safetensors$/ },
      { part: 'vocoder', path: /^vocoder\.safetensors$/ },
      { part: 'upscaler', path: /^spatial_upscaler_x2_v1_1\.safetensors$/ },
    ],
    tensors: ['transformer.adaln_single.linear.weight'],
    companion: {
      repoId: 'mlx-community/gemma-3-12b-it-4bit',
      revision: '86cc6a8dedbc456dd0e4af01a9d09f396f77e558',
      bytes: 8_068_021_302,
    },
    sourceLicense: 'ltx-2-community-license-agreement',
    isStaged: true,
  },
  {
    id: 'qwen3-tts',
    title: 'Qwen3-TTS',
    kind: 'audio',
    runtime: 'mlx-audio',
    modelType: 'qwen3_tts',
    parts: [
      { part: 'model', path: /^model\.safetensors$/ },
      { part: 'speech tokenizer', path: /^speech_tokenizer\/model\.safetensors$/ },
      { part: 'tokenizer', path: /^(?:tokenizer|vocab)\.json$/ },
    ],
    tensors: [],
    isStaged: false,
  },
]
