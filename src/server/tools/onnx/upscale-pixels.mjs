// @ts-check

import { axisWeights, blendTiles, cropBuffer } from './tiling.mjs'

/**
 * @typedef {import('./tiling.mjs').PixelBuffer} PixelBuffer
 * @typedef {import('./tiling.mjs').TilePlan} TilePlan
 * @typedef {import('./tiling.mjs').WeightedTile} WeightedTile
 * @typedef {(input: PixelBuffer) => Promise<PixelBuffer>} RunTile
 */

/**
 * @param {PixelBuffer} buffer
 * @returns {void}
 */
export function premultiplyAlpha(buffer) {
  if (buffer.channels !== 4) {
    return
  }

  for (let index = 0; index < buffer.data.length; index += 4) {
    const alpha = buffer.data[index + 3] ?? 0

    buffer.data[index] = Math.round(((buffer.data[index] ?? 0) * alpha) / 255)
    buffer.data[index + 1] = Math.round(((buffer.data[index + 1] ?? 0) * alpha) / 255)
    buffer.data[index + 2] = Math.round(((buffer.data[index + 2] ?? 0) * alpha) / 255)
  }
}

/**
 * @param {PixelBuffer} buffer
 * @returns {void}
 */
export function unpremultiplyAlpha(buffer) {
  if (buffer.channels !== 4) {
    return
  }

  for (let index = 0; index < buffer.data.length; index += 4) {
    const alpha = buffer.data[index + 3] ?? 0

    if (alpha === 0) {
      buffer.data[index] = 0
      buffer.data[index + 1] = 0
      buffer.data[index + 2] = 0

      continue
    }

    buffer.data[index] = Math.min(255, Math.round(((buffer.data[index] ?? 0) * 255) / alpha))
    buffer.data[index + 1] = Math.min(
      255,
      Math.round(((buffer.data[index + 1] ?? 0) * 255) / alpha),
    )
    buffer.data[index + 2] = Math.min(
      255,
      Math.round(((buffer.data[index + 2] ?? 0) * 255) / alpha),
    )
  }
}

/**
 * Tiles one decoded buffer, runs the model per tile and blends the result.
 * @param {{ buffer: PixelBuffer, plan: TilePlan, scale: number, runTile: RunTile, signal?: AbortSignal }} params
 * @returns {Promise<PixelBuffer>}
 */
export async function upscalePixels(params) {
  const { buffer, plan, scale, runTile } = params
  /** @type {WeightedTile[]} */
  const weighted = []

  for (const tile of plan.tiles) {
    params.signal?.throwIfAborted()

    const column = plan.columns[tile.column]
    const row = plan.rows[tile.row]

    if (column === undefined || row === undefined) {
      throw new Error('Tile plan index out of range')
    }

    const output = await runTile(cropBuffer(buffer, tile.source))

    if (
      output.width !== tile.dest.width ||
      output.height !== tile.dest.height ||
      output.channels !== buffer.channels
    ) {
      throw new Error('Executor returned a tile of the wrong size')
    }

    weighted.push({
      buffer: output,
      dest: tile.dest,
      weightsX: axisWeights(column, scale),
      weightsY: axisWeights(row, scale),
    })
  }

  return blendTiles({
    width: plan.sourceWidth * scale,
    height: plan.sourceHeight * scale,
    channels: buffer.channels,
    tiles: weighted,
  })
}
