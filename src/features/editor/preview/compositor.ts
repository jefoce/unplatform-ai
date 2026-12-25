import { isNil } from 'lodash-es'

import { type ClipMask, MASK_FEATHER, MASK_SHAPES } from '@/core/editor/clip-mask'
import { rgbOf } from '@/core/editor/colors'
import { gradeCorners } from '@/core/editor/grade-corners'
import { clipGrade } from '@/core/editor/looks'
import { type ClipPicture, clipPicture, contentLayout } from '@/core/editor/picture'
import { pictureId, renderedProject } from '@/core/editor/rendered-project'
import { clipAt } from '@/core/editor/setting-points'
import { clipsInOrder, isClipActive } from '@/core/editor/timeline-math'
import { drawnClip } from '@/core/editor/title-layout'
import type { EditorClip, EditorProject } from '@/core/editor/types'
import type { PixelSize } from '@/core/media/geometry'

import { createPictureProgram, Uniforms } from './gl-program'
import type { GradeTables } from './grade-tables'
import { GradeTextures } from './grade-textures'
import {
  type BindParams,
  type DrawParams,
  type FrameSource,
  type PictureFrame,
  type QuadParams,
  type StoredTexture,
  usesLevels,
  WARM_LIGHT,
  WHITE_LIGHT,
} from './picture-draw'

interface RenderParams {
  project: EditorProject
  timelineSec: number
  frameOf: FrameSource

  /** Finished picture of this moment from memory. It replaces every clip. */
  finished: EditorClip | null
  tables: GradeTables
}

/** Draws the project into one canvas, clip by clip from bottom to top. */
export class Compositor {
  private readonly canvas: HTMLCanvasElement | OffscreenCanvas
  private readonly gl: WebGL2RenderingContext
  private readonly uniforms: Uniforms
  private readonly textures = new Map<string, StoredTexture>()
  private readonly gradeTextures: GradeTextures

  /** Pictures that are uploaded already. A blurred background shows the same one again. */
  private readonly fresh = new Set<string>()

  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: true,
      preserveDrawingBuffer: true,
    })

    if (isNil(gl)) {
      throw new Error('This webview has no WebGL 2')
    }

    this.canvas = canvas
    this.gl = gl
    this.uniforms = new Uniforms(gl, createPictureProgram(gl))
    this.uniforms.unit('uPicture', 0)
    this.gradeTextures = new GradeTextures(gl, this.uniforms)
    this.gradeTextures.show(null)
  }

  resize(size: PixelSize): void {
    if (this.canvas.width !== size.width || this.canvas.height !== size.height) {
      this.canvas.width = size.width
      this.canvas.height = size.height
    }
  }

  clear(background: string): void {
    const { gl, canvas } = this

    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.clearColor(...rgbOf(background), 1)
    gl.clear(gl.COLOR_BUFFER_BIT)
  }

  render(params: RenderParams): void {
    const { timelineSec, frameOf, finished, tables } = params
    const project = renderedProject(params.project)
    const exact = timelineSec * project.fps

    this.clear(project.background)
    this.fresh.clear()

    let clips = clipsInOrder(project)

    if (!isNil(finished) && this.hasPicture(finished, frameOf(finished, 0))) {
      clips = [finished]
    }

    for (const clip of clips) {
      if (clip.kind === 'audio' || !isClipActive(clip, Math.floor(exact + 0.001))) {
        continue
      }

      const at = Math.max(0, exact - clip.startFrame)
      const frame = frameOf(clip, Math.floor(at + 0.001))

      if (!this.hasPicture(clip, frame)) {
        continue
      }

      const shown = drawnClip(project, clipAt(clip, at))

      this.draw({
        project,
        clip: shown,
        frame,
        picture: clipPicture(project, { clip: shown, frame: at }),
        timeSec: at / project.fps,
        table: tables.tableOf(pictureId(clip.id), clip.grade),
      })
    }

    this.dropUnused(clips)
  }

  /** A player between two frames keeps its last picture. Without one there is nothing to show. */
  private hasPicture(clip: EditorClip, frame: PictureFrame | null): frame is PictureFrame {
    return !isNil(frame) && (frame.isHeld !== true || this.textures.has(pictureId(clip.id)))
  }

  draw(params: DrawParams): void {
    const { project, clip, picture, frame, timeSec, table } = params
    const { canvas } = this

    if (picture.alpha <= 0) {
      return
    }

    const scale = canvas.width / project.size.width
    const layout = contentLayout(clip, { canvas: project.size, source: frame.size })

    this.bind({ id: pictureId(clip.id), frame, hasLevels: usesLevels(picture) })
    this.setGrade(clip)
    this.gradeTextures.show(table)
    this.setMask(clip.mask)

    this.drawQuad({
      center: [picture.centerX * canvas.width, picture.centerY * canvas.height],
      size: {
        width: layout.size.width * scale * picture.scale,
        height: layout.size.height * scale * picture.scale,
      },
      crop: layout.crop,
      picture,
      timeSec,
    })
  }

  private drawQuad(params: QuadParams): void {
    const { center, size, crop, picture } = params
    const { uniforms, canvas } = this

    uniforms.pair('uCanvas', [canvas.width, canvas.height])
    uniforms.pair('uCenter', center)
    uniforms.pair('uSize', [size.width, size.height])
    uniforms.pair('uCrop', [crop.width, crop.height])
    uniforms.number('uRotation', picture.rotation)
    uniforms.number('uAlpha', picture.alpha)
    uniforms.number('uFlash', picture.flash)
    uniforms.number('uTime', params.timeSec)
    this.setEffects(picture)
    this.gl.drawArrays(this.gl.TRIANGLE_STRIP, 0, 4)
  }

  private setGrade(clip: EditorClip): void {
    this.uniforms.number('uCorners', gradeCorners(clip.grade))
    const { adjust, look, lookAmount } = clipGrade(clip)
    const { uniforms } = this

    uniforms.colors('uGain', [...adjust.gain, ...look.gain])
    uniforms.colors('uLift', [...adjust.lift, ...look.lift])
    uniforms.colors('uGamma', [...adjust.gamma, ...look.gamma])
    uniforms.numbers('uSaturation', [adjust.saturation, look.saturation])
    uniforms.number('uLook', lookAmount)
  }

  private setMask(mask: ClipMask | null): void {
    const { uniforms } = this

    if (isNil(mask)) {
      uniforms.number('uMaskShape', -1)

      return
    }

    uniforms.number('uMaskShape', MASK_SHAPES.indexOf(mask.shape))
    uniforms.pair('uMaskPlace', [mask.x, mask.y])
    uniforms.pair('uMaskSize', [mask.width, mask.height])
    uniforms.number('uMaskTurn', (mask.turn * Math.PI) / 180)
    uniforms.number('uMaskRound', mask.round / 100)
    uniforms.number('uMaskSoft', (mask.feather / 100) * MASK_FEATHER)
    uniforms.number('uMaskInvert', Number(mask.isInverted))
  }

  private setEffects(picture: ClipPicture): void {
    const { uniforms } = this
    const { values, isWarm } = picture
    const light = isWarm ? WARM_LIGHT : WHITE_LIGHT

    uniforms.pair('uBlur', [picture.blurX, picture.blurY])
    uniforms.number('uEdge', values.edgeSigma)
    uniforms.number('uHalation', values.halation)
    uniforms.number('uMirror', Number(values.isMirrored))
    uniforms.number('uBars', values.bars)
    uniforms.colors('uLight', light)
    uniforms.number('uGlow', values.glowSigma)
    uniforms.number('uGlowMix', values.glowMix)
    uniforms.number('uSharpen', values.sharpen)
    uniforms.number('uSplit', picture.split)
    uniforms.number('uVignette', values.vignetteAngle)
    uniforms.number('uScan', values.scanlines)
    uniforms.number('uGrain', values.grain)
    uniforms.number('uBlock', values.pixelBlock)
  }

  private bind(params: BindParams): void {
    const { id, frame, hasLevels } = params
    const { gl } = this
    const stored = this.textures.get(id)
    const texture = stored?.texture ?? gl.createTexture()
    const isSame = !isNil(frame.version) && stored?.version === frame.version
    const isCurrent = !isNil(stored) && (isSame || frame.isHeld === true || this.fresh.has(id))

    gl.bindTexture(gl.TEXTURE_2D, texture)

    if (!isCurrent) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, frame.image)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      this.textures.set(id, { texture, version: frame.version })
    }

    this.fresh.add(id)
    this.setLevels(hasLevels)
  }

  /** Smaller copies of the bound picture. */
  private setLevels(hasLevels: boolean): void {
    const { gl } = this
    const filter = hasLevels ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR

    if (hasLevels) {
      gl.generateMipmap(gl.TEXTURE_2D)
    }

    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter)
  }

  private dropUnused(clips: EditorClip[]): void {
    const ids = new Set(
      clips.map((clip) => {
        return pictureId(clip.id)
      }),
    )

    for (const [id, stored] of this.textures) {
      if (!ids.has(id)) {
        this.gl.deleteTexture(stored.texture)
        this.textures.delete(id)
      }
    }
  }
}
