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

/** Program with one quad bound, ready to draw. */
export function createPictureProgram(gl: WebGL2RenderingContext): WebGLProgram {
  const program = gl.createProgram()

  gl.attachShader(program, compile(gl, { type: gl.VERTEX_SHADER, text: VERTEX_SHADER }))
  gl.attachShader(program, compile(gl, { type: gl.FRAGMENT_SHADER, text: FRAGMENT_SHADER }))
  gl.linkProgram(program)

  if (gl.getProgramParameter(program, gl.LINK_STATUS) !== true) {
    throw new Error(gl.getProgramInfoLog(program) ?? 'The preview could not start')
  }

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)

  const corner = gl.getAttribLocation(program, 'aCorner')

  gl.enableVertexAttribArray(corner)
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0)

  gl.useProgram(program)
  gl.enable(gl.BLEND)
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA)

  return program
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
