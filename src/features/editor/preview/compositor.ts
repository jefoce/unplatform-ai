import { isNil } from 'lodash-es'

import { rgbOf } from '@/core/editor/colors'
import { clipGrade } from '@/core/editor/looks'
import { type ClipPicture, clipPicture, contentLayout } from '@/core/editor/picture'
import { pictureId, renderedProject } from '@/core/editor/rendered-project'
import { clipAt } from '@/core/editor/setting-points'
import { clipsInOrder, isClipActive } from '@/core/editor/timeline-math'
import { drawnClip } from '@/core/editor/title-layout'
import type { EditorClip, EditorProject } from '@/core/editor/types'
import { GRADE_TABLE_SIDE } from '@/core/grade/grade-cube'
import type { PixelSize } from '@/core/media/geometry'

import { createPictureProgram, Uniforms } from './gl-program'
import type { GradeTable, GradeTables } from './grade-tables'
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

/** Texture unit of the color table. The picture uses the first one. */
const GRADE_UNIT = 1
const GRADE_TEXTURES_MAX = 16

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
  private readonly gradeTextures = new Map<string, WebGLTexture>()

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
    this.uniforms.unit('uGradeTable', GRADE_UNIT)
    this.setTable(null)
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
    this.setTable(table)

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
    const { adjust, look, lookAmount } = clipGrade(clip)
    const { uniforms } = this

    uniforms.colors('uGain', [...adjust.gain, ...look.gain])
    uniforms.colors('uLift', [...adjust.lift, ...look.lift])
    uniforms.colors('uGamma', [...adjust.gamma, ...look.gamma])
    uniforms.numbers('uSaturation', [adjust.saturation, look.saturation])
    uniforms.number('uLook', lookAmount)
  }

  /** Binds the color table of a grade. Without one an empty texture stays bound. */
  private setTable(table: GradeTable | null): void {
    const { gl } = this
    const key = table?.key ?? ''
    const known = this.gradeTextures.get(key)

    this.uniforms.number('uHasGrade', Number(!isNil(table)))
    gl.activeTexture(gl.TEXTURE0 + GRADE_UNIT)
    gl.bindTexture(gl.TEXTURE_3D, known ?? gl.createTexture())

    if (isNil(known)) {
      this.uploadTable(table)
      this.gradeTextures.set(key, gl.getParameter(gl.TEXTURE_BINDING_3D) as WebGLTexture)
      this.dropTables(key)
    }

    gl.activeTexture(gl.TEXTURE0)
  }

  private uploadTable(table: GradeTable | null): void {
    const { gl } = this
    const isEmptyTable = isNil(table)
    const side = isEmptyTable ? 1 : GRADE_TABLE_SIDE
    const colors = table?.colors ?? new Float32Array(3)

    gl.texImage3D(
      ...([gl.TEXTURE_3D, 0, gl.RGB16F, side, side, side, 0] as const),
      ...([gl.RGB, gl.FLOAT, colors] as const),
    )

    for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) {
      gl.texParameteri(gl.TEXTURE_3D, axis, gl.CLAMP_TO_EDGE)
    }

    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  }

  /** A drag makes many tables. The empty one and the newest stay. */
  private dropTables(current: string): void {
    const [, oldest] = this.gradeTextures.keys()

    if (this.gradeTextures.size <= GRADE_TEXTURES_MAX || isNil(oldest) || oldest === current) {
      return
    }

    this.gl.deleteTexture(this.gradeTextures.get(oldest) ?? null)
    this.gradeTextures.delete(oldest)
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
