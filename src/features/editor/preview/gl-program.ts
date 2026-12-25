import { isNil, isUndefined } from 'lodash-es'

import { FRAGMENT_SHADER, VERTEX_SHADER } from './shader'

interface ShaderSource {
  type: number
  text: string
}

function compile(gl: WebGL2RenderingContext, source: ShaderSource): WebGLShader {
  const shader = gl.createShader(source.type)

  if (isNil(shader)) {
    throw new Error('The preview could not start')
  }

  gl.shaderSource(shader, source.text)
  gl.compileShader(shader)

  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS) !== true) {
    throw new Error(gl.getShaderInfoLog(shader) ?? 'The preview could not start')
  }

  return shader
}

/** Every program reads its corners or points from this attribute. */
const PLACE_ATTRIBUTE = 0

export interface ProgramSource {
  vertex: string
  fragment: string

  /** Name of the first attribute. */
  attribute: string
}

export function createProgram(gl: WebGL2RenderingContext, source: ProgramSource): WebGLProgram {
  const program = gl.createProgram()

  gl.attachShader(program, compile(gl, { type: gl.VERTEX_SHADER, text: source.vertex }))
  gl.attachShader(program, compile(gl, { type: gl.FRAGMENT_SHADER, text: source.fragment }))
  gl.bindAttribLocation(program, PLACE_ATTRIBUTE, source.attribute)
  gl.linkProgram(program)

  if (gl.getProgramParameter(program, gl.LINK_STATUS) !== true) {
    throw new Error(gl.getProgramInfoLog(program) ?? 'The preview could not start')
  }

  return program
}

/** One quad over the whole target, kept in its own vertex array. */
export function createQuad(gl: WebGL2RenderingContext): WebGLVertexArrayObject {
  const quad = gl.createVertexArray()

  gl.bindVertexArray(quad)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(PLACE_ATTRIBUTE)
  gl.vertexAttribPointer(PLACE_ATTRIBUTE, 2, gl.FLOAT, false, 0, 0)

  return quad
}

/** Program that draws a clip onto the canvas. */
export function createPictureProgram(gl: WebGL2RenderingContext): WebGLProgram {
  return createProgram(gl, {
    vertex: VERTEX_SHADER,
    fragment: FRAGMENT_SHADER,
    attribute: 'aCorner',
  })
}

/** Sets uniforms by name and caches their locations. */
export class Uniforms {
  private readonly gl: WebGL2RenderingContext
  private readonly program: WebGLProgram
  private readonly locations = new Map<string, WebGLUniformLocation | null>()

  constructor(gl: WebGL2RenderingContext, program: WebGLProgram) {
    this.gl = gl
    this.program = program
  }

  /** Unit of a texture. */
  unit(name: string, value: number): void {
    this.gl.uniform1i(this.location(name), value)
  }

  number(name: string, value: number): void {
    this.gl.uniform1f(this.location(name), value)
  }

  quad(name: string, value: readonly [number, number, number, number]): void {
    this.gl.uniform4f(this.location(name), ...value)
  }

  pair(name: string, value: readonly [number, number]): void {
    this.gl.uniform2f(this.location(name), ...value)
  }

  colors(name: string, value: readonly number[]): void {
    this.gl.uniform3fv(this.location(name), value)
  }

  numbers(name: string, value: readonly number[]): void {
    this.gl.uniform1fv(this.location(name), value)
  }

  private location(name: string): WebGLUniformLocation | null {
    const known = this.locations.get(name)

    if (!isUndefined(known)) {
      return known
    }

    const found = this.gl.getUniformLocation(this.program, name)

    this.locations.set(name, found)

    return found
  }
}
