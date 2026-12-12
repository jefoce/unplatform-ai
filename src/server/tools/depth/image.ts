import 'server-only'

import type { DepthMapToolInputs } from '@/core/tools/depth-map'
import { TOOL_CATALOG } from '@/core/tools/tool-catalog'
import type { ToolOutput } from '@/core/tools/tool-output'

import sharp, { sharpQueue } from '../../media/sharp'
import { createDepthSetup } from '../blur-background/depth'
import { readSource } from '../blur-background/read'
import type { SourceImage } from '../source'
import { depthBytesOf, depthRangeOf } from './map'

export interface RunDepthImageParams {
  source: SourceImage
  inputs: DepthMapToolInputs
  signal?: AbortSignal
}

/**
 * One Depth map image at the source size, grayscale PNG.
 */
export async function runDepthImage(params: RunDepthImageParams): Promise<ToolOutput> {
  const { source, inputs, signal } = params
  const image = await readSource(source.file)
  const setup = await createDepthSetup({ detail: inputs.detail })
  const map = await setup.executor.run(image, signal)

  signal?.throwIfAborted()

  const bytes = depthBytesOf({
    data: map.data,
    depthMode: setup.depthMode,
    range: depthRangeOf([map.data]),
    isNearDark: inputs.invert,
  })

  const png = await sharpQueue.run(() => {
    return sharp(Buffer.from(bytes), {
      raw: { width: map.width, height: map.height, channels: 1 },
    })
      .resize(image.width, image.height, { fit: 'fill', kernel: 'lanczos3' })
      .toColourspace('b-w')
      .png()
      .toBuffer()
  })

  return {
    data: png,
    ext: 'png',
    kind: 'image',
    width: image.width,
    height: image.height,
    label: TOOL_CATALOG.depth_map.label,
  }
}
