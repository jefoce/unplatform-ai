import type { ClipPicture } from '@/core/editor/picture'
import type { EditorClip, EditorProject } from '@/core/editor/types'
import type { PixelSize } from '@/core/media/geometry'

import type { GradeTable } from './grade-tables'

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

  /** Color table of the grade, null without one. */
  table: GradeTable | null
}

/** One rectangle to draw, in pixels of the canvas. */
export interface QuadParams {
  center: readonly [number, number]
  size: PixelSize
  crop: PixelSize
  picture: ClipPicture
  timeSec: number
}

/** Colors of the light a transition fades through. */
export const WHITE_LIGHT = [1, 1, 1]
export const WARM_LIGHT = [1, 0.72, 0.38]

export interface BindParams {
  id: string
  frame: PictureFrame

  /** Smaller copies of the picture, for soft effects. */
  hasLevels: boolean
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
