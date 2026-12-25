import { effectValues } from '@/core/editor/effects'
import type { ClipPicture } from '@/core/editor/picture'
import { type EditorClip, type EditorProject, NO_ADJUST } from '@/core/editor/types'
import type { PixelSize } from '@/core/media/geometry'

export interface PictureFrame {
  image: TexImageSource
  size: PixelSize

  /** Still pictures keep their texture until this changes. Videos send null. */
  version: string | null

  /** The player is between two frames. The last texture stays on screen. */
  isHeld?: boolean
}

/** Picture of a clip at one of its frames, or null while it loads. */
export type FrameSource = (clip: EditorClip, frame: number) => PictureFrame | null

export interface DrawParams {
  project: EditorProject
  clip: EditorClip
  picture: ClipPicture
  frame: PictureFrame
  timeSec: number
}

/** One rectangle to draw, in pixels of the canvas or of the bar picture. */
export interface QuadParams {
  surface: PixelSize
  center: readonly [number, number]
  size: PixelSize
  crop: PixelSize
  picture: ClipPicture
  timeSec: number

  /** Brightness, 1 is unchanged. */
  dim: number

  /** See-through parts turn black instead of showing what is below. */
  isOnBlack?: boolean

  /** A texture has its first row at the top, the canvas at the bottom. */
  isTexture: boolean
}

/** Colors of the light a transition fades through. */
export const WHITE_LIGHT = [1, 1, 1]
export const WARM_LIGHT = [1, 0.72, 0.38]

/** Largest side of a picture with bars. A clip can be scaled to four times the canvas. */
const BAR_EDGE_MAX = 2048

/** Size of the picture with bars, in pixels. */
export function barSurface(params: DrawParams, canvasWidth: number): PixelSize {
  const { project, clip } = params
  const box = boxSize(project, clip)
  const wanted = canvasWidth / project.size.width
  const scale = Math.min(wanted, BAR_EDGE_MAX / Math.max(box.width, box.height))

  return {
    width: Math.max(2, Math.round(box.width * scale)),
    height: Math.max(2, Math.round(box.height * scale)),
  }
}

/** The clip without anything that must run after the bars are in place. */
export function plainOf(params: DrawParams): Pick<DrawParams, 'clip' | 'picture'> {
  const clip = { ...params.clip, look: 'none', adjust: NO_ADJUST } as const

  return {
    clip,
    picture: {
      ...params.picture,
      alpha: 1,
      scale: 1,
      rotation: 0,
      flash: 0,
      blurX: 0,
      blurY: 0,
      split: 0,
      values: effectValues([]),
    },
  }
}

export interface BindParams {
  id: string
  frame: PictureFrame

  /** Smaller copies of the picture, for soft effects. */
  hasLevels: boolean
}

export function boxSize(project: EditorProject, clip: EditorClip): PixelSize {
  return {
    width: clip.box.width * project.size.width,
    height: clip.box.height * project.size.height,
  }
}

export function usesLevels(picture: ClipPicture): boolean {
  const { glowMix, pixelBlock, edgeSigma, halation } = picture.values
  const softest = Math.max(picture.blurX, picture.blurY, glowMix, pixelBlock, edgeSigma, halation)

  return softest > 0
}

export interface StoredTexture {
  texture: WebGLTexture
  version: string | null
}
