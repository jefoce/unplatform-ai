import 'server-only'

import { MAX_IMAGE_PIXELS } from '@/core/constants'
import type { DepthMapToolInputs } from '@/core/tools/depth-map'
import { TOOL_CATALOG } from '@/core/tools/tool-catalog'
import type { ToolOutput } from '@/core/tools/tool-output'

import { createDepthSetup } from '../blur-background/depth'
import type { SourceImage } from '../source'

export interface RunDepthImageParams {
  source: SourceImage
  inputs: DepthMapToolInputs
  signal?: AbortSignal
}

/**
 * One Depth map image at the source size, grayscale PNG.
 * The engine decodes the source and encodes the PNG, so the raw frame and the f32 map never enter this process.
 */
export async function runDepthImage(params: RunDepthImageParams): Promise<ToolOutput> {
  const { source, inputs, signal } = params
  const setup = await createDepthSetup({ detail: inputs.detail })

  const reply = await setup.executor.runImage(
    {
      sourcePath: source.file,
      maxImagePixels: MAX_IMAGE_PIXELS,
      depthMode: setup.depthMode,
      isNearDark: inputs.invert,
    },
    signal,
  )

  signal?.throwIfAborted()

  return {
    data: Buffer.from(reply.data),
    ext: 'png',
    kind: 'image',
    width: reply.width,
    height: reply.height,
    label: TOOL_CATALOG.depth_map.label,
  }
}
