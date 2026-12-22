export const MLX_MODEL_KINDS = ['image', 'video', 'audio'] as const

export type MlxModelKind = (typeof MLX_MODEL_KINDS)[number]

export const LTX_LAYOUT_ID = 'ltx-2.5'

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

export interface MlxLayout {
  id: string
  title: string
  kind: MlxModelKind

  /** Prefixes of `model_type` in the root config.json. */
  modelTypes: readonly string[]

  /** `_class_name` in model_index.json. Read only when config.json names no type. */
  pipelineClass?: string

  /** Tensor that identifies a repo with neither file. */
  markerTensor?: string
  parts: readonly MlxPartRule[]

  /** Weights whose headers must hold one name of every group. */
  weights: RegExp
  tensorGroups: readonly (readonly string[])[]
  width?: MlxWidthRule

  /** Encoder and transformer load one after the other, so only the larger one counts. */
  isStaged: boolean
}

/**
 * Layouts mlx-serve loads, read from `src/plugins/<name>/config.zig` on main, 2026-12-22,
 * and loaders. https://github.com/ddalcu/mlx-serve/tree/main/src/plugins
 * A new layout is a new row here, checked against the pinned engine version.
 */
export const MLX_LAYOUTS: readonly MlxLayout[] = [
  {
    id: 'flux2-klein',
    title: 'FLUX.2 klein',
    kind: 'image',
    modelTypes: ['flux2'],
    markerTensor: 'double_stream_modulation_img.linear.weight',
    parts: [
      { part: 'transformer', path: /^transformer\/[^/]+\.safetensors$/ },
      { part: 'text encoder', path: /^text_encoder\/[^/]+\.safetensors$/ },
      { part: 'VAE', path: /^vae\/[^/]+\.safetensors$/ },
      { part: 'tokenizer', path: /^tokenizer\/tokenizer\.json$/ },
    ],
    weights: /^transformer\/[^/]+\.safetensors$/,
    tensorGroups: [
      ['double_stream_modulation_img.linear.weight'],
      ['single_stream_modulation.linear.weight'],
      ['single_transformer_blocks.0.attn.to_qkv_mlp_proj.weight'],
    ],
    // 4B and 9B. The larger dev model has another text encoder.
    width: { tensor: 'x_embedder.weight', widths: [3072, 4096] },
    isStaged: false,
  },
  {
    id: 'qwen-image-2.1',
    title: 'Qwen-Image-2.1',
    kind: 'image',
    modelTypes: ['qwen_image'],
    pipelineClass: 'QwenImage21Pipeline',
    parts: [
      { part: 'transformer', path: /^transformer\/[^/]+\.safetensors$/ },
      { part: 'text encoder', path: /^text_encoder\/[^/]+\.safetensors$/ },
      { part: 'VAE', path: /^vae\/[^/]+\.safetensors$/ },
      { part: 'tokenizer', path: /^processor\/tokenizer\.json$/ },
    ],
    weights: /^transformer\/[^/]+\.safetensors$/,
    // mflux saves `modulation.layers.1`, which the engine's loader does not read.
    tensorGroups: [['modulation.1.weight', 'modulation.0.weight'], ['txt_in.in_layer.weight']],
    isStaged: false,
  },
  {
    id: 'krea-2',
    title: 'Krea 2',
    kind: 'image',
    modelTypes: ['krea2_turbo', 'krea2_raw'],
    parts: [
      { part: 'transformer', path: /^transformer_[^/]+\.safetensors$/ },
      { part: 'text encoder', path: /^text_encoder\/[^/]+\.safetensors$/ },
      { part: 'VAE', path: /^vae\/[^/]+\.safetensors$/ },
      { part: 'tokenizer', path: /^tokenizer\/tokenizer\.json$/ },
    ],
    weights: /^transformer_[^/]+\.safetensors$/,
    tensorGroups: [['blocks.0.attn.wk.weight'], ['txtmlp.1.weight']],
    isStaged: false,
  },
  {
    id: 'h3-image',
    title: 'MiniMax-H3-Image',
    kind: 'image',
    modelTypes: ['minimax_h3_image'],
    parts: [
      { part: 'transformer', path: /^transformer\.safetensors$/ },
      { part: 'text encoder', path: /^text_encoder\.safetensors$/ },
      { part: 'VAE', path: /^image_vae\.safetensors$/ },
      { part: 'tokenizer', path: /^tokenizer\.json$/ },
    ],
    weights: /^transformer\.safetensors$/,
    tensorGroups: [['blocks.0.attn.out_proj.weight']],
    isStaged: true,
  },
  {
    id: LTX_LAYOUT_ID,
    title: 'LTX-2.5',
    kind: 'video',
    modelTypes: ['AudioVideo'],
    parts: [
      { part: 'transformer', path: /^transformer-(?:distilled|dev)\.safetensors$/ },
      { part: 'connector', path: /^connector\.safetensors$/ },
      { part: 'text encoder', path: /^gemma4-12b-ltx-v1\/[^/]+\.safetensors$/ },
      { part: 'text encoder settings', path: /^gemma4-12b-ltx-v1\/config\.json$/ },
      { part: 'VAE', path: /^vae_decoder\.safetensors$/ },
    ],
    weights: /^transformer-(?:distilled|dev)\.safetensors$/,
    tensorGroups: [['transformer.adaln_single.linear.weight']],
    isStaged: false,
  },
  {
    id: 'h3-video',
    title: 'MiniMax-H3',
    kind: 'video',
    modelTypes: ['minimax_h3'],
    parts: [
      { part: 'transformer', path: /^transformer\.safetensors$/ },
      { part: 'text encoder', path: /^text_encoder\.safetensors$/ },
      { part: 'video VAE', path: /^video_vae\.safetensors$/ },
      { part: 'tokenizer', path: /^tokenizer\.json$/ },
    ],
    weights: /^transformer\.safetensors$/,
    tensorGroups: [['blocks.0.attn.out_proj.weight'], ['video_patch_proj.weight']],
    isStaged: true,
  },
  {
    id: 'qwen3-tts',
    title: 'Qwen3-TTS',
    kind: 'audio',
    modelTypes: ['qwen3_tts'],
    parts: [
      { part: 'model', path: /^model\.safetensors$/ },
      { part: 'speech tokenizer', path: /^speech_tokenizer\/model\.safetensors$/ },
      { part: 'tokenizer', path: /^(?:tokenizer|vocab)\.json$/ },
    ],
    weights: /^model\.safetensors$/,
    tensorGroups: [],
    isStaged: false,
  },
  {
    id: 'kokoro',
    title: 'Kokoro',
    kind: 'audio',
    modelTypes: ['kokoro'],
    parts: [
      { part: 'model', path: /^model\.safetensors$/ },
      { part: 'voices', path: /^voices\.safetensors$/ },
      { part: 'pronunciation dictionary', path: /^g2p\/us_gold\.json$/ },
    ],
    weights: /^model\.safetensors$/,
    tensorGroups: [],
    isStaged: false,
  },
  {
    id: 'ace-step',
    title: 'ACE-Step',
    kind: 'audio',
    modelTypes: ['acestep'],
    parts: [
      { part: 'model', path: /^model\.safetensors$/ },
      { part: 'text encoder', path: /^text_encoder\/model\.safetensors$/ },
      { part: 'VAE', path: /^vae\.safetensors$/ },
    ],
    weights: /^model\.safetensors$/,
    tensorGroups: [],
    isStaged: false,
  },
]
