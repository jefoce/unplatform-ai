import 'server-only'

import fs from 'node:fs/promises'

import { isNil } from 'lodash-es'

import type { ToolSegmentResult } from '@/core/api/tools'
import { isRecordSource, type ToolSource } from '@/core/schemas/tool-record'

import { isDemoMode } from '../../config/mock-mode'
import { demoFilePath, type DemoToolSourceRef, matchTool } from '../../demo/fixtures'
import sharp, { sharpQueue } from '../../media/sharp'
import type { ToolSegmentParams } from '../segmenter'
import { resolveSource } from '../source'

export function isSegmentMockMode(): boolean {
  return isDemoMode() || process.env.SEGMENT_MOCK === '1'
}

function demoSource(source: ToolSource): DemoToolSourceRef {
  if (isRecordSource(source)) {
    return { recordId: source.recordId, versionId: source.outputId }
  }

  return { uploadId: source.uploadId }
}

async function fixtureMask(source: ToolSource): Promise<ToolSegmentResult | null> {
  const fixture = matchTool({ tool: 'segment', source: demoSource(source) })
  const relative = fixture?.mask

  if (isNil(relative)) {
    return null
  }

  const file = demoFilePath(relative)

  if (isNil(file)) {
    return null
  }

  const png = await fs.readFile(file)

  return { mask: `data:image/png;base64,${png.toString('base64')}`, score: 0.99 }
}

async function demoMask(source: ToolSource): Promise<ToolSegmentResult | null> {
  if (!isDemoMode()) {
    return null
  }

  return fixtureMask(source)
}

/**
 * Draws a deterministic circle around the first positive point.
 * E2E and tests run without the model pack.
 */
export async function mockSegmentImage(params: ToolSegmentParams): Promise<ToolSegmentResult> {
  const mask = await demoMask(params.source)

  if (!isNil(mask)) {
    return mask
  }

  return drawMockMask(params)
}

async function drawMockMask(params: ToolSegmentParams): Promise<ToolSegmentResult> {
  const { source, inputs } = params
  const image = await resolveSource(source, 'Click segmentation')

  const anchor =
    inputs.points.find((point) => {
      return point.label === 1
    }) ?? inputs.points[0]

  const centerX = anchor?.x ?? image.width / 2
  const centerY = anchor?.y ?? image.height / 2
  const radius = Math.max(8, Math.round(Math.min(image.width, image.height) / 4))
  const mask = new Uint8Array(image.width * image.height)

  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      const dx = x - centerX
      const dy = y - centerY

      if (dx * dx + dy * dy <= radius * radius) {
        mask[y * image.width + x] = 255
      }
    }
  }

  const png = await sharpQueue.run(async () => {
    return sharp(Buffer.from(mask), {
      raw: { width: image.width, height: image.height, channels: 1 },
    })
      .toColourspace('b-w')
      .png()
      .toBuffer()
  })

  return {
    mask: `data:image/png;base64,${png.toString('base64')}`,
    score: 0.99,
  }
}
