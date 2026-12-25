import { isNil } from 'lodash-es'

import { rgbOf } from '@/core/editor/colors'
import { clipPicture, contentLayout } from '@/core/editor/picture'
import { pictureId, renderedProject } from '@/core/editor/rendered-project'
import { clipAt } from '@/core/editor/setting-points'
import { clipsInOrder, isClipActive } from '@/core/editor/timeline-math'
import { drawnClip } from '@/core/editor/title-layout'
import type { EditorClip, EditorProject } from '@/core/editor/types'
import { engineGradeOf, hasGradeEffects } from '@/core/grade/grade'
import type { PixelSize } from '@/core/media/geometry'

import type { FilmEngine } from './film-engine'
import { FilmPass } from './film-pass'
import { createPictureProgram, createQuad, Uniforms } from './gl-program'
import type { GradeTables } from './grade-tables'
import { GradeTextures } from './grade-textures'
import {
  type BindParams,
  type DrawParams,
  filmMoment,
  filmSize,
  type FrameSource,
  type PictureFrame,
  type QuadParams,
  type StoredTexture,
  usesLevels,
} from './picture-draw'
import { setEffects, setGrade, setMask } from './picture-uniforms'

interface RenderParams {
  project: EditorProject
  timelineSec: number
  frameOf: FrameSource

  /** Finished picture of this moment from memory. It replaces every clip. */
  finished: EditorClip | null
  tables: GradeTables

  /** Null until it is loaded. Film and lens effects of a grade wait for it. */
  film: FilmEngine | null
}

/** Draws the project into one canvas, clip by clip from bottom to top. */
export class Compositor {
  private readonly canvas: HTMLCanvasElement | OffscreenCanvas
  private readonly gl: WebGL2RenderingContext
  private readonly uniforms: Uniforms
  private readonly textures = new Map<string, StoredTexture>()
  private readonly gradeTextures: GradeTextures
  private readonly program: WebGLProgram
  private readonly quad: WebGLVertexArrayObject
  private filmPass: FilmPass | null = null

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
    this.program = createPictureProgram(gl)
    this.quad = createQuad(gl)
    this.uniforms = new Uniforms(gl, this.program)
    gl.useProgram(this.program)
    gl.enable(gl.BLEND)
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
    const { timelineSec, frameOf, finished, tables, film } = params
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
        film,
      })
    }

    this.dropUnused(clips)
  }

  /** A player between two frames keeps its last picture. Without one there is nothing to show. */
  private hasPicture(clip: EditorClip, frame: PictureFrame | null): frame is PictureFrame {
    return !isNil(frame) && (frame.isHeld !== true || this.textures.has(pictureId(clip.id)))
  }

  draw(params: DrawParams): void {
    const { project, clip, picture, frame, timeSec } = params
    const { canvas } = this

    if (picture.alpha <= 0) {
      return
    }

    const scale = canvas.width / project.size.width
    const layout = contentLayout(clip, { canvas: project.size, source: frame.size })

    this.useProgram()
    this.showPicture(params)
    setGrade(this.uniforms, clip)
    setMask(this.uniforms, clip.mask)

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

  /** The film pass uses programs of its own. */
  private useProgram(): void {
    const { gl } = this

    gl.useProgram(this.program)
    gl.viewport(0, 0, this.canvas.width, this.canvas.height)
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  }

  /**
   * Binds the picture of a clip. With film or lens effects in its grade that is a finished one,
   * which needs no color table any more.
   */
  private showPicture(params: DrawParams): void {
    const { clip, picture, frame, table, film } = params
    const { gl, canvas } = this
    const { grade } = clip
    const id = pictureId(clip.id)
    const hasLevels = usesLevels(picture)

    if (isNil(film) || isNil(grade) || !hasGradeEffects(grade)) {
      this.bind({ id, frame, hasLevels })
      this.gradeTextures.show(table)

      return
    }

    const size = filmSize(frame.size, canvas)
    const stored = this.bind({ id, frame, hasLevels: size.width < frame.size.width })

    this.filmPass ??= new FilmPass(gl, this.quad)

    const done = this.filmPass.render({
      engine: film,
      settings: engineGradeOf(grade),
      frame: filmMoment(clip, params.timeSec),
      size,
      picture: stored,
      table,
    })

    this.useProgram()
    this.gradeTextures.show(null)
    gl.bindTexture(gl.TEXTURE_2D, done)
    gl.generateMipmap(gl.TEXTURE_2D)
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
    setEffects(uniforms, picture)
    this.gl.drawArrays(this.gl.TRIANGLE_STRIP, 0, 4)
  }

  private bind(params: BindParams): WebGLTexture {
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

    return texture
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
