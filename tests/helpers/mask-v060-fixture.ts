import fs from 'node:fs/promises'
import path from 'node:path'

import { z } from 'zod'

import { MaskFrameSchema } from '@/core/mask/frame'

const MaskV060CaseSchema = z.object({
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  featherPx: z.number(),
  isGuide: z.boolean(),
  frame: MaskFrameSchema.optional(),
  source: z.string(),
  result: z.string(),
  masks: z.array(z.string()),
  expected: z.string(),
})

const MaskV060ManifestSchema = z.object({
  cases: z.record(z.string(), MaskV060CaseSchema),
})

type MaskV060Case = z.infer<typeof MaskV060CaseSchema>

export interface MaskV060Fixture {
  name: string
  width: number
  height: number
  featherPx: number
  isGuide: boolean
  frame: MaskV060Case['frame']
  sourceFile: string
  result: Buffer
  masks: { png: Buffer }[]
  expected: Buffer
}

const FIXTURE_ROOT = path.join(import.meta.dirname, '..', 'fixtures', 'mask-v060')

export async function loadMaskV060Fixtures(): Promise<MaskV060Fixture[]> {
  const raw = await fs.readFile(path.join(FIXTURE_ROOT, 'manifest.json'), 'utf8')
  const manifest = MaskV060ManifestSchema.parse(JSON.parse(raw) as unknown)
  const fixtures: MaskV060Fixture[] = []

  for (const [name, entry] of Object.entries(manifest.cases)) {
    const masks = await Promise.all(
      entry.masks.map(async (rel) => {
        return { png: await fs.readFile(path.join(FIXTURE_ROOT, rel)) }
      }),
    )

    fixtures.push({
      name,
      width: entry.width,
      height: entry.height,
      featherPx: entry.featherPx,
      isGuide: entry.isGuide,
      frame: entry.frame,
      sourceFile: path.join(FIXTURE_ROOT, entry.source),
      result: await fs.readFile(path.join(FIXTURE_ROOT, entry.result)),
      masks,
      expected: await fs.readFile(path.join(FIXTURE_ROOT, entry.expected)),
    })
  }

  return fixtures
}
