import fs from 'node:fs/promises'
import path from 'node:path'

import sharp from 'sharp'

import type { MaskCompositeReport } from '@/core/mask/composite-report'
import { compositeMaskResult } from '@/server/tools/mask/composite'
import type { FinalMaskDebug } from '@/server/tools/mask/post-process'

interface SeamCompositeParams {
  root: string
  blending?: 'natural' | 'simple'
  isGuide?: boolean
}

export interface SeamCompositeResult {
  png: Buffer
  report: MaskCompositeReport | null
  debug: FinalMaskDebug | null
}

export async function compositeSeam(params: SeamCompositeParams): Promise<SeamCompositeResult> {
  const { root, blending, isGuide } = params
  const result = await fs.readFile(path.join(root, 'model.png'))
  const mask = await fs.readFile(path.join(root, 'mask.png'))
  let report: MaskCompositeReport | null = null
  let debug: FinalMaskDebug | null = null

  const png = await compositeMaskResult({
    sourceFile: path.join(root, 'base.png'),
    result,
    masks: [{ png: mask }],
    featherPx: 0,
    isGuide: isGuide ?? true,
    blending,
    onMaskReport: (snapshot) => {
      report = snapshot
    },
    onMaskDebug: (snapshot) => {
      debug = snapshot
    },
  })

  return { png, report, debug }
}

export async function rawPng(png: Buffer): Promise<Buffer> {
  return sharp(png).ensureAlpha().raw().toBuffer()
}
