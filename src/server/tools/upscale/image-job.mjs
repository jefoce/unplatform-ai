// @ts-check
import sharp from '../onnx/sharp-engine.mjs'

import { decodeUpscale, encodeRaw } from '../onnx/image-decode.mjs'
import { planTiles } from '../onnx/tiling.mjs'
import { premultiplyAlpha, unpremultiplyAlpha, upscalePixels } from '../onnx/upscale-pixels.mjs'

/**
 * @typedef {import('../onnx/tiling.mjs').PixelBuffer} PixelBuffer
 * @typedef {import('../onnx/tiling.mjs').TilePlan} TilePlan
 */

/**
 * @param {PixelBuffer} input
 * @param {number} scale
 * @returns {Promise<PixelBuffer>}
 */
async function mockTile(input, scale) {
  const width = input.width * scale
  const height = input.height * scale
  const decoded = await sharp(Buffer.from(input.data), {
    raw: {
      width: input.width,
      height: input.height,
      channels: /** @type {1 | 2 | 3 | 4} */ (input.channels),
    },
  })
    .resize(width, height, { kernel: 'cubic' })
    .raw()
    .toBuffer({ resolveWithObject: true })

  return {
    width: decoded.info.width,
    height: decoded.info.height,
    channels: input.channels,
    data: new Uint8ClampedArray(decoded.data),
  }
}

/**
 * Runs the whole upscale job: decode, tile, run the model, blend and encode.
 * @param {import('../onnx/worker-core.mjs').WorkerCore | null} core
 * @param {Record<string, any>} job
 * @param {((core: any, request: any, input: any) => Promise<any>) | null} runTileInfer
 * @returns {Promise<{ result: { type: string, id: number, width: number, height: number, data: ArrayBuffer, mask?: ArrayBuffer, ext?: string, hasAlpha?: boolean, epUsed?: string, isNoFaces?: boolean, isGray?: boolean }, transfer: ArrayBuffer[] }>}
 */
export async function runUpscaleImageJob(core, job, runTileInfer) {
  const buffer = await decodeUpscale(job.sourcePath ?? job.sourceData, job.maxImagePixels)
  const scale = Number(job.scale)

  if (buffer.hasAlpha) {
    premultiplyAlpha(buffer)
  }

  const tileSize = Number.isFinite(Number(job.tileSize)) ? Number(job.tileSize) : 512
  const overlap = Number.isFinite(Number(job.overlap)) ? Number(job.overlap) : 32
  const plan =
    job.plan ??
    planTiles({
      width: buffer.width,
      height: buffer.height,
      scale,
      tileSize,
      overlap,
    })

  let epUsed = 'mock'

  const runTile = job.mock
    ? /** @param {PixelBuffer} input */ (input) => mockTile(input, scale)
    : /** @param {PixelBuffer} input */ (input) => {
        if (core === null || runTileInfer === null) {
          throw new Error('The upscale child has no model client')
        }

        return runTileInfer(
          core,
          { modelPath: job.modelPath, scale, idleMs: job.idleMs },
          input,
        ).then((tile) => {
          epUsed = tile.epUsed

          return tile.output
        })
      }

  const totalTiles = plan.tiles.length
  let doneTiles = 0

  /**
   * Counts each finished tile so the host can show real progress.
   * @param {PixelBuffer} input
   */
  const runTileWithProgress = async (input) => {
    const output = await runTile(input)

    doneTiles += 1

    if (core !== null && totalTiles > 0) {
      core.progress(job.id, Math.round((doneTiles / totalTiles) * 100))
    }

    return output
  }

  const blended = await upscalePixels({ buffer, plan, scale, runTile: runTileWithProgress })

  if (buffer.hasAlpha) {
    unpremultiplyAlpha(blended)
  }

  const format = job.format === 'png' || buffer.hasAlpha ? 'png' : 'jpeg'
  const encoded = await encodeRaw(
    blended.data,
    blended.width,
    blended.height,
    blended.channels,
    format,
  )
  const bytes = /** @type {ArrayBuffer} */ (
    encoded.data.buffer.slice(
      encoded.data.byteOffset,
      encoded.data.byteOffset + encoded.data.byteLength,
    )
  )

  return {
    result: {
      type: 'image',
      id: job.id,
      width: blended.width,
      height: blended.height,
      ext: encoded.ext,
      hasAlpha: buffer.hasAlpha,
      data: bytes,
      epUsed,
    },
    transfer: [bytes],
  }
}
