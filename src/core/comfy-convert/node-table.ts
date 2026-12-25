import { isKeyOf } from '../guards'
import type { MEDIA_KINDS } from '../media/media-types'

export type MediaKind = (typeof MEDIA_KINDS)[number]

export interface FieldRule {
  field: string

  /** Position of the saved value, or -1 when it is not known. */
  widget: number
}

/** Frame counts must be mod * n + add. */
export interface FrameRule {
  mod: number
  add: number
}

export interface Unpacker {
  type: string

  /** Its only input, and the type of the bundle. */
  input: string
  bundle: string
  outputs: readonly OutputPort[]
}

export interface OutputPort {
  name: string
  type: string
}

/** One output of an unpack node that can be the finished result. */
export interface BundleChoice {
  unpacker: Unpacker
  slot: number
  kind: 'image' | 'video'
}

export interface OutputRule {
  kind: MediaKind

  /** Input that carries the result. */
  media: string

  /** Ways to take the result out of a private bundle. `media` is then the bundle input. */
  bundle?: readonly BundleChoice[]

  /** Set when the node opens a private bundle and gives the finished frames out itself. */
  own?: number
  audio?: string
  fps?: string

  /** Position of the frame rate widget when it is not linked. */
  fpsWidget?: number
  isPreview?: boolean
}

/** Nodes that end a workflow. */
export const OUTPUT_NODES: Record<string, OutputRule> = {
  SaveImage: { kind: 'image', media: 'images' },
  SaveImageAdvanced: { kind: 'image', media: 'images' },
  SaveImageWebsocket: { kind: 'image', media: 'images' },
  'Image Save': { kind: 'image', media: 'images' },
  'Image Saver': { kind: 'image', media: 'images' },
  'easy imageSave': { kind: 'image', media: 'images' },
  'Image Saver Simple': { kind: 'image', media: 'images' },
  'easy saveImageLazy': { kind: 'image', media: 'images' },
  SaveImageKJ: { kind: 'image', media: 'images' },
  SaveImageWithAlpha: { kind: 'image', media: 'images' },
  'Save Image With Prompt Data': { kind: 'image', media: 'images' },
  'Save Images Mikey': { kind: 'image', media: 'images' },
  SaveMetaData: { kind: 'image', media: 'image' },
  PreviewImage: { kind: 'image', media: 'images', isPreview: true },
  VHS_VideoCombine: {
    kind: 'video',
    media: 'images',
    audio: 'audio',
    fps: 'frame_rate',
    fpsWidget: 0,
  },
  SaveVideo: { kind: 'video', media: 'video' },
  SaveWEBM: { kind: 'video', media: 'images', fps: 'fps', fpsWidget: 2 },
  SaveAnimatedWEBP: { kind: 'video', media: 'images', fps: 'fps', fpsWidget: 1 },
  SaveAnimatedPNG: { kind: 'video', media: 'images', fps: 'fps', fpsWidget: 1 },
}

export interface LoaderRule {
  kind: MediaKind

  /** What each output slot carries. */
  outputs: readonly LoaderOutput[]

  /** Set when the node takes the picture through this input, so the node itself stays. */
  imageInput?: string
}

/** @internal */
export const LOADER_OUTPUTS = [
  'image',
  'mask',
  'video',
  'audio',
  'frames',
  'info',
  'width',
  'height',
  'none',
] as const

export type LoaderOutput = (typeof LOADER_OUTPUTS)[number]

/** Nodes that read a file the user picks. */
export const LOADER_NODES: Record<string, LoaderRule> = {
  LoadImage: { kind: 'image', outputs: ['image', 'mask'] },
  LoadImageOutput: { kind: 'image', outputs: ['image', 'mask'] },
  LoadImageMask: { kind: 'image', outputs: ['mask'] },
  LoadAndResizeImage: { kind: 'image', outputs: ['image', 'mask', 'width', 'height', 'none'] },
  'Image Load': { kind: 'image', outputs: ['image', 'mask', 'none'] },
  AUSBOSS_NODES_LoadImagePad: { kind: 'image', outputs: [], imageInput: 'source_image' },
  LoadVideo: { kind: 'video', outputs: ['video'] },
  VHS_LoadVideo: { kind: 'video', outputs: ['image', 'frames', 'audio', 'info'] },
  VHS_LoadVideoPath: { kind: 'video', outputs: ['image', 'frames', 'audio', 'info'] },
  LoadAudio: { kind: 'audio', outputs: ['audio'] },
  VHS_LoadVideoFFmpeg: { kind: 'video', outputs: ['image', 'mask', 'audio', 'info'] },
  VHS_LoadVideoFFmpegPath: { kind: 'video', outputs: ['image', 'mask', 'audio', 'info'] },
  VHS_LoadAudio: { kind: 'audio', outputs: ['audio', 'none'] },
  LoadImageFromUrl: { kind: 'image', outputs: ['image', 'mask', 'none'] },
  'easy loadImageBase64': { kind: 'image', outputs: ['image', 'mask'] },
  VHS_LoadAudioUpload: { kind: 'audio', outputs: ['audio', 'none'] },
}

/** Splits one packed reference list into numbered pictures, videos and sounds. */
export const REFERENCE_SPLITTER = 'MiniMaxH3ReferenceSplitter'

export const REFERENCE_LOADER = 'MiniMaxH3MediaLoader'

/** Editors that keep files and timing inside one private widget. Nothing outside can fill them. */
export const TIMELINE_NODES: readonly string[] = ['LTXDirector', 'MiniMaxH3DirectorCS']

/** Prompt text fields, with the widget position used when the field is not linked. */
export const TEXT_ENCODERS: Record<string, FieldRule> = {
  CLIPTextEncode: { field: 'text', widget: 0 },
  CLIPTextEncodeFlux: { field: 't5xxl', widget: 1 },
  CLIPTextEncodeSDXL: { field: 'text_g', widget: 6 },
  TextEncodeQwenImageEdit: { field: 'prompt', widget: 0 },
  TextEncodeQwenImageEditPlus: { field: 'prompt', widget: 0 },
  TextEncodeQwenImage21: { field: 'prompt', widget: 0 },
  TextEncodeKrea2OstrisEdit: { field: 'prompt', widget: 0 },
  Krea2EditGroundedEncode: { field: 'prompt', widget: 0 },
  MiniMaxH3ImageToVideo: { field: 'prompt', widget: 0 },
  MiniMaxH3ReferenceToVideo: { field: 'prompt', widget: 0 },
  WanVideoTextEncode: { field: 'positive_prompt', widget: 0 },
  WanVideoTextEncodeCached: { field: 'positive_prompt', widget: 2 },
}

/** Plain text boxes. */
export const TEXT_SOURCES: readonly string[] = [
  'PrimitiveNode',
  'PrimitiveStringMultiline',
  'PrimitiveString',
  'StringConstantMultiline',
  'StringConstant',
  'Text Multiline',
  'CR Text',
  'easy positive',
]

/** Editors that build prompt text from a form. */
export const TEXT_BUILDERS: readonly string[] = ['Ideogram4PromptBuilderKJ']

export interface SizeRule {
  width: number
  height: number
  length?: number

  /** Frame counts must be mod * n + add. */
  frames?: FrameRule
}

const WAN_FRAMES = { mod: 4, add: 1 }

const LTX_FRAMES = { mod: 8, add: 1 }

const H3_FRAMES = { mod: 17, add: 5 }

/** Nodes that decide the output size, with widget positions. */
export const SIZE_NODES: Record<string, SizeRule> = {
  EmptyLatentImage: { width: 0, height: 1 },
  EmptySD3LatentImage: { width: 0, height: 1 },
  EmptyFlux2LatentImage: { width: 0, height: 1 },
  EmptyHunyuanImageLatent: { width: 0, height: 1 },
  EmptyHunyuanLatentVideo: { width: 0, height: 1, length: 2, frames: WAN_FRAMES },
  EmptyHunyuanVideo15Latent: { width: 0, height: 1, length: 2, frames: WAN_FRAMES },
  EmptyLTXVLatentVideo: { width: 0, height: 1, length: 2, frames: LTX_FRAMES },
  WanImageToVideo: { width: 0, height: 1, length: 2, frames: WAN_FRAMES },
  WanFirstLastFrameToVideo: { width: 0, height: 1, length: 2, frames: WAN_FRAMES },
  MiniMaxH3ImageToVideo: { width: 1, height: 2, length: 3, frames: H3_FRAMES },
  MiniMaxH3ReferenceToVideo: { width: 1, height: 2, length: 3, frames: H3_FRAMES },
}

/** Number boxes. Each output slot is one value the app may take over. */
export const NUMBER_SOURCES: readonly string[] = [
  'INTConstant',
  'FloatConstant',
  'PrimitiveInt',
  'PrimitiveFloat',
  'easy int',
  'easy float',
  'ResolutionSelector',
]

/** Random seeds, with the widget position. */
export const SEED_FIELDS: Record<string, FieldRule> = {
  KSampler: { field: 'seed', widget: 0 },
  KSamplerAdvanced: { field: 'noise_seed', widget: 1 },
  RandomNoise: { field: 'noise_seed', widget: 0 },
  UltimateSDUpscale: { field: 'seed', widget: 1 },
  SamplerCustom: { field: 'noise_seed', widget: 1 },
}

/** Nodes that make new pixels. A pipeline without one is a utility such as sharpen or trim. */
export const SAMPLER_NODES: readonly string[] = [
  'KSampler',
  'KSamplerAdvanced',
  'SamplerCustom',
  'SamplerCustomAdvanced',
  'UltimateSDUpscale',
  'LTXVLoopingSampler',
  'WanVideoSampler',
]

/** These take whichever input is connected, so a missing input is fine. */
export const FIRST_INPUT_SWITCHES: readonly string[] = [
  'Any Switch (rgthree)',
  'easy anythingIndexSwitch',
]

/** Both branches of this switch count as optional in ComfyUI, but losing one can empty the result. */
export const BRANCH_SWITCH = 'ComfySwitchNode'

/** Canvas helpers that never reach the server. */
export const CANVAS_NODES: readonly string[] = [
  'Note',
  'MarkdownNote',
  'Label (rgthree)',
  'Fast Groups Bypasser (rgthree)',
  'Fast Groups Muter (rgthree)',
  'Fast Bypasser (rgthree)',
  'Fast Muter (rgthree)',
  'Bookmark (rgthree)',
  'SetNode',
  'GetNode',
  'easy setNode',
  'easy getNode',
  'Reroute',
  'Reroute (rgthree)',
  'PrimitiveNode',
]

export function lookup<T>(table: Record<string, T>, type: string): T | null {
  if (Object.hasOwn(table, type) && isKeyOf(table, type)) {
    return table[type] ?? null
  }

  return null
}
