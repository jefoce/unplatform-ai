import { isNil, map } from 'lodash-es'

import { rgbOf } from '@/core/editor/colors'
import { clipGrade } from '@/core/editor/looks'
import {
  barSigma,
  type ClipPicture,
  clipPicture,
  contentLayout,
  hasBars,
} from '@/core/editor/picture'
import { clipAt } from '@/core/editor/setting-points'
import { clipsInOrder, isClipActive } from '@/core/editor/timeline-math'
import { drawnClip } from '@/core/editor/title-layout'
import {
  DEFAULT_BACKGROUND,
  type EditorClip,
  type EditorProject,
  FULL_BOX,
} from '@/core/editor/types'
import type { PixelSize } from '@/core/media/geometry'

import { createPictureProgram, Uniforms } from './gl-program'
import {
  barSurface,
  type BindParams,
  boxSize,
  type DrawParams,
  type FrameSource,
  type PictureFrame,
  plainOf,
  type QuadParams,
  type StoredTexture,
  usesLevels,
  WARM_LIGHT,
  WHITE_LIGHT,
} from './picture-draw'
import { PictureTarget } from './picture-target'

interface RenderParams {
  project: EditorProject
  timelineSec: number
  frameOf: FrameSource

  /** Finished picture of this moment from memory. It replaces every clip. */
  finished: EditorClip | null
}

/** Draws the project into one canvas, clip by clip from bottom to top. */
export class Compositor {
  private readonly canvas: HTMLCanvasElement | OffscreenCanvas
  private readonly gl: WebGL2RenderingContext
  private readonly uniforms: Uniforms
  private readonly textures = new Map<string, StoredTexture>()
  private bars: PictureTarget | null = null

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
    const { project, timelineSec, frameOf, finished } = params
    const exact = timelineSec * project.fps

    this.clear(project.background)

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
      })
    }

    this.dropUnused(clips)
  }

  /** A player between two frames keeps its last picture. Without one there is nothing to show. */
  private hasPicture(clip: EditorClip, frame: PictureFrame | null): frame is PictureFrame {
    return !isNil(frame) && (frame.isHeld !== true || this.textures.has(clip.id))
  }

  draw(params: DrawParams): void {
    const { project, clip, picture, frame, timeSec } = params
    const { canvas } = this

    if (picture.alpha <= 0) {
      return
    }

    const scale = canvas.width / project.size.width
    const sizes = { canvas: project.size, source: frame.size }
    let layout = contentLayout(clip, sizes)

    if (hasBars(clip)) {
      this.drawBars(params)
      layout = contentLayout({ ...clip, fit: 'fill' }, { ...sizes, source: boxSize(project, clip) })
    } else {
      this.bind({ id: clip.id, frame, hasLevels: usesLevels(picture) })
    }

    this.setGrade(clip)

    this.drawQuad({
      surface: canvas,
      center: [picture.centerX * canvas.width, picture.centerY * canvas.height],
      size: {
        width: layout.size.width * scale * picture.scale,
        height: layout.size.height * scale * picture.scale,
      },
      crop: layout.crop,
      picture,
      timeSec,
      dim: 1,
      isTexture: false,
    })
  }

  /** Puts the picture on its bars first. Effects then run over both, the same as in the export. */
  private drawBars(params: DrawParams): void {
    const { frame, timeSec } = params
    const { clip, picture } = plainOf(params)
    const { gl, canvas } = this
    const surface = barSurface(params, canvas.width)
    const sizes = { canvas: surface, source: frame.size }
    const whole = { ...clip, box: FULL_BOX }
    const back = contentLayout({ ...whole, fit: 'fill' }, sizes)
    const front = contentLayout({ ...whole, fit: 'fit' }, sizes)
    const isBlur = clip.fit === 'blur'
    const color = isBlur ? DEFAULT_BACKGROUND : clip.barColor

    const quad = {
      surface,
      center: [surface.width / 2, surface.height / 2],
      timeSec,
      isTexture: true,
    } as const

    this.bars = PictureTarget.ensure(this.bars, gl)
    this.bars.begin(surface, rgbOf(color))
    this.bind({ id: clip.id, frame, hasLevels: isBlur })
    this.setGrade(clip)

    if (isBlur) {
      const sigma = barSigma(clip)

      this.drawQuad({
        ...quad,
        ...back,
        picture: { ...picture, blurX: sigma, blurY: sigma },
        dim: clip.barLight / 100,
        isOnBlack: true,
      })
    }

    this.drawQuad({ ...quad, ...front, picture, dim: 1 })
    this.bars.end(canvas)
    gl.bindTexture(gl.TEXTURE_2D, this.bars.texture)
    this.setLevels(usesLevels(params.picture))
  }

  private drawQuad(params: QuadParams): void {
    const { surface, center, size, crop, picture, isTexture } = params
    const flip = isTexture ? 1 : -1
    const { uniforms } = this

    uniforms.pair('uCanvas', [surface.width, surface.height])
    uniforms.pair('uCenter', center)
    uniforms.pair('uSize', [size.width, size.height])
    uniforms.pair('uCrop', [crop.width, crop.height])
    uniforms.number('uFlip', flip)
    uniforms.number('uRotation', picture.rotation)
    uniforms.number('uAlpha', picture.alpha)
    uniforms.number('uFlash', picture.flash)
    uniforms.number('uTime', params.timeSec)
    uniforms.number('uDim', params.dim)
    uniforms.number('uOnBlack', Number(params.isOnBlack ?? false))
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
    const isCurrent = !isNil(stored) && (isSame || frame.isHeld === true)

    gl.bindTexture(gl.TEXTURE_2D, texture)

    if (!isCurrent) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, frame.image)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      this.textures.set(id, { texture, version: frame.version })
    }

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
    const ids = new Set(map(clips, 'id'))

    for (const [id, stored] of this.textures) {
      if (!ids.has(id)) {
        this.gl.deleteTexture(stored.texture)
        this.textures.delete(id)
      }
    }
  }
}
