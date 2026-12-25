import { isEmpty, isNil } from 'lodash-es'

import type { EngineGrade } from '@/core/grade/grade'
import type { PixelSize } from '@/core/media/geometry'

import type { FilmEngine } from './film-engine'
import {
  DUST_FRAGMENT,
  DUST_VERTEX,
  FILM_FRAGMENT,
  FILM_VERTEX,
  PLACE_FRAGMENT,
} from './film-shader'
import { createProgram, type ProgramSource, Uniforms } from './gl-program'
import type { GradeTable } from './grade-tables'
import { GradeTextures } from './grade-textures'

interface Stage {
  program: WebGLProgram
  uniforms: Uniforms
}

interface Target {
  texture: WebGLTexture
  frame: WebGLFramebuffer
}

interface FilmStep {
  from: Target
  to: Target
}

interface FilmParams {
  engine: FilmEngine
  settings: EngineGrade

  /** Film frame of this moment. Grain, dust and shake depend on it alone. */
  frame: number

  /** Size of the result. */
  size: PixelSize
  picture: WebGLTexture
  table: GradeTable | null
}

/** Texture unit of the grain. The picture and the color table use the first two. */
const GRAIN_UNIT = 2
const FULL_SHORT_SIDE = 1080
const SPOT_NUMBERS = 4
const SIZES_MAX = 4

/**
 * Draws one picture with the film and lens effects of its grade into a texture. The compositor
 * then places that texture like any other picture.
 */
export class FilmPass {
  private readonly gl: WebGL2RenderingContext
  private readonly quad: WebGLVertexArrayObject
  private readonly place: Stage
  private readonly film: Stage
  private readonly dust: Stage
  private readonly tables: GradeTextures
  private readonly spots: WebGLVertexArrayObject
  private readonly spotBuffer: WebGLBuffer
  private readonly grain: WebGLTexture
  private grainCell = 0
  private readonly targets = new Map<string, readonly [Target, Target]>()

  constructor(gl: WebGL2RenderingContext, quad: WebGLVertexArrayObject) {
    this.gl = gl
    this.quad = quad

    this.place = this.stage({ vertex: FILM_VERTEX, fragment: PLACE_FRAGMENT, attribute: 'aCorner' })
    this.tables = new GradeTextures(gl, this.place.uniforms)
    this.film = this.stage({ vertex: FILM_VERTEX, fragment: FILM_FRAGMENT, attribute: 'aCorner' })
    this.film.uniforms.unit('uGrainTile', GRAIN_UNIT)
    this.dust = this.stage({ vertex: DUST_VERTEX, fragment: DUST_FRAGMENT, attribute: 'aSpot' })

    this.grain = gl.createTexture()
    this.spots = gl.createVertexArray()
    this.spotBuffer = gl.createBuffer()
    gl.bindVertexArray(this.spots)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.spotBuffer)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, SPOT_NUMBERS, gl.FLOAT, false, 0, 0)
    gl.bindVertexArray(quad)
  }

  /** The finished picture. It stays valid until the next call. */
  render(params: FilmParams): WebGLTexture {
    const { gl } = this
    const [placed, done] = this.targetsOf(params.size)

    gl.disable(gl.BLEND)
    gl.viewport(0, 0, params.size.width, params.size.height)
    this.drawPlaced(params, placed)
    this.drawFilm(params, { from: placed, to: done })
    this.drawDust(params)
    gl.enable(gl.BLEND)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)

    return done.texture
  }

  private stage(source: ProgramSource): Stage {
    const program = createProgram(this.gl, source)

    this.gl.useProgram(program)

    return { program, uniforms: new Uniforms(this.gl, program) }
  }

  private drawPlaced(params: FilmParams, target: Target): void {
    const { gl } = this
    const { engine, settings, frame, size, picture, table } = params
    const { program, uniforms } = this.place

    const shift = engine.weaveShift({
      frame,
      short: Math.min(size.width, size.height),
      weave: settings.weave,
    })

    const rays = engine.lensRays({ ...settings, ...shift }, size)

    gl.useProgram(program)
    this.tables.show(table)
    gl.bindTexture(gl.TEXTURE_2D, picture)
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.frame)
    uniforms.pair('uSize', [size.width, size.height])
    uniforms.pair('uShift', [shift.shiftX, shift.shiftY])
    uniforms.number('uBend', rays[0].bend)

    uniforms.numbers(
      'uZoom',
      rays.map((ray) => {
        return ray.zoom
      }),
    )

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }

  private drawFilm(params: FilmParams, step: FilmStep): void {
    const { gl } = this
    const { engine, settings, frame, size } = params
    const { program, uniforms } = this.film
    const short = Math.min(size.width, size.height)
    const offset = engine.grainOffset(frame)

    gl.useProgram(program)
    this.setGrain(engine, Math.max(1, (settings.grainSize * short) / FULL_SHORT_SIDE))
    gl.bindTexture(gl.TEXTURE_2D, step.from.texture)
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.bindFramebuffer(gl.FRAMEBUFFER, step.to.frame)
    uniforms.pair('uSize', [size.width, size.height])

    uniforms.quad('uSigma', [
      engine.SOFTEN_SIGMA * short,
      engine.edgeSigma(settings.edgeBlur) * short,
      engine.HALATION_SIGMA * short,
      engine.BLOOM_SIGMA * short,
    ])

    uniforms.number('uSoften', settings.soften)
    uniforms.number('uEdgeBlur', settings.edgeBlur)
    uniforms.number('uHalation', settings.halation)
    uniforms.number('uBloom', settings.bloom)
    uniforms.number('uVignette', settings.vignette)
    uniforms.number('uFlicker', engine.flickerGain(frame, settings.flicker))
    uniforms.number('uGrain', settings.grain)
    uniforms.number('uGrainColor', settings.grainColor)
    uniforms.pair('uGrainOffset', [offset.x, offset.y])
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }

  /** Dust goes over the finished picture as soft points. */
  private drawDust(params: FilmParams): void {
    const { gl } = this
    const { engine, settings, frame, size } = params
    const spots = engine.dustSpots({ frame, size, dust: settings.dust })

    if (isEmpty(spots)) {
      return
    }

    const numbers = spots.flatMap(({ x, y, radius, light }) => {
      return [x, y, radius, light]
    })

    gl.useProgram(this.dust.program)
    this.dust.uniforms.pair('uSize', [size.width, size.height])
    this.dust.uniforms.number('uCover', engine.SPOT_COVER)
    gl.enable(gl.BLEND)
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE)
    gl.bindVertexArray(this.spots)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.spotBuffer)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(numbers), gl.DYNAMIC_DRAW)
    gl.drawArrays(gl.POINTS, 0, spots.length)
    gl.bindVertexArray(this.quad)
  }

  /** The noise of the engine itself. It only changes with the grain size and the picture size. */
  private setGrain(engine: FilmEngine, cell: number): void {
    const { gl } = this

    gl.activeTexture(gl.TEXTURE0 + GRAIN_UNIT)
    gl.bindTexture(gl.TEXTURE_2D, this.grain)

    if (cell !== this.grainCell) {
      const side = engine.TILE_SIDE

      gl.texImage2D(
        ...([gl.TEXTURE_2D, 0, gl.R32F, side, side, 0] as const),
        ...([gl.RED, gl.FLOAT, engine.grainTile(cell)] as const),
      )

      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
      this.grainCell = cell
    }

    gl.activeTexture(gl.TEXTURE0)
  }

  /** Clips of different shapes can share one moment, so a few sizes stay. */
  private targetsOf(size: PixelSize): readonly [Target, Target] {
    const key = `${size.width}x${size.height}`
    const known = this.targets.get(key)

    if (!isNil(known)) {
      return known
    }

    const [oldest] = this.targets

    if (this.targets.size >= SIZES_MAX && !isNil(oldest)) {
      const [oldKey, old] = oldest

      for (const target of old) {
        this.gl.deleteTexture(target.texture)
        this.gl.deleteFramebuffer(target.frame)
      }

      this.targets.delete(oldKey)
    }

    const made = [this.target(size), this.target(size)] as const

    this.targets.set(key, made)

    return made
  }

  private target(size: PixelSize): Target {
    const { gl } = this
    const texture = gl.createTexture()
    const frame = gl.createFramebuffer()

    gl.bindTexture(gl.TEXTURE_2D, texture)

    gl.texImage2D(
      ...([gl.TEXTURE_2D, 0, gl.RGBA8, size.width, size.height, 0] as const),
      ...([gl.RGBA, gl.UNSIGNED_BYTE, null] as const),
    )

    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame)

    gl.framebufferTexture2D(
      ...([gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D] as const),
      ...([texture, 0] as const),
    )

    return { texture, frame }
  }
}
