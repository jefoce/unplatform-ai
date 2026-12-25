import 'server-only'

import { z } from 'zod'

import { MAX_IMAGE_PIXELS } from '@/core/constants'
import type { EngineGrade } from '@/core/grade/grade'
import type { BytesToolOutput } from '@/core/tools/tool-output'

import { openGradeClient } from './client'

const ImageReplySchema = z.object({
  data: z.instanceof(Uint8Array),
  ext: z.string(),
  width: z.number(),
  height: z.number(),
  hasAlpha: z.boolean(),
})

interface RunGradeImageParams {
  sourcePath: string
  settings: EngineGrade
  signal: AbortSignal
}

/**
 * Grades one picture at full size. No pixels pass through the server process.
 */
export async function runGradeImage(params: RunGradeImageParams): Promise<BytesToolOutput> {
  const { sourcePath, settings, signal } = params
  const client = await openGradeClient(signal)

  try {
    const reply = await client.request({
      type: 'image',
      sourcePath,
      maxImagePixels: MAX_IMAGE_PIXELS,
      settings,
    })

    return { ...ImageReplySchema.parse(reply), kind: 'image' }
  } finally {
    await client.close()
  }
}
