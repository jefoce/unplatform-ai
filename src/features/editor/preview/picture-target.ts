import { isNil } from 'lodash-es'

import type { PixelSize } from '@/core/media/geometry'

/** A picture the compositor draws into and then uses like any other source. */
export class PictureTarget {
  readonly texture: WebGLTexture
  private readonly gl: WebGL2RenderingContext
  private readonly buffer: WebGLFramebuffer
  private size: PixelSize = { width: 0, height: 0 }

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl
    this.texture = gl.createTexture()
    this.buffer = gl.createFramebuffer()
  }

  /** Everything drawn from here on lands in the texture. */
  begin(size: PixelSize, color: readonly [number, number, number]): void {
    const { gl } = this

    gl.bindTexture(gl.TEXTURE_2D, this.texture)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.buffer)

    if (this.size.width !== size.width || this.size.height !== size.height) {
      this.size = size

      gl.texImage2D(
        ...([gl.TEXTURE_2D, 0, gl.RGBA, size.width, size.height, 0] as const),
        ...([gl.RGBA, gl.UNSIGNED_BYTE, null] as const),
      )

      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)

      gl.framebufferTexture2D(
        ...([gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.texture, 0] as const),
      )
    }

    gl.viewport(0, 0, size.width, size.height)
    gl.clearColor(...color, 1)
    gl.clear(gl.COLOR_BUFFER_BIT)
  }

  /** Back to the canvas. */
  end(canvas: PixelSize): void {
    const { gl } = this

    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, canvas.width, canvas.height)
  }

  static ensure(target: PictureTarget | null, gl: WebGL2RenderingContext): PictureTarget {
    if (isNil(target)) {
      return new PictureTarget(gl)
    }

    return target
  }
}
