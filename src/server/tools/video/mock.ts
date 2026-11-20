import 'server-only'

import fs from 'node:fs/promises'

/**
 * Video tools copy frames when this is set.
 * No model runs.
 */
export function isVideoToolMockMode(): boolean {
  return process.env.VIDEO_TOOL_MOCK === '1'
}

export interface CopyFrameParams {
  source: string
  target: string
}

export async function copyFrame(params: CopyFrameParams): Promise<void> {
  const { source, target } = params

  await fs.copyFile(source, target)
}
