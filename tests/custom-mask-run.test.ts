import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { UpaiJobSchema } from '../src/core/protocol/upai'

const FIXTURE = path.join(
  process.cwd(),
  'docs/protocol/upai-1/fixtures/job-image-outputs-mask.json',
)

describe('custom mask run job', () => {
  it('replays the recorded pack response through the job schema', () => {
    const raw: unknown = JSON.parse(fs.readFileSync(FIXTURE, 'utf8'))
    const job = UpaiJobSchema.parse(raw)

    expect(job.status).toBe('completed')

    expect(
      job.outputs?.map((output) => {
        return output.role
      }),
    ).toEqual(['primary', 'mask'])

    expect(job.progress?.percent).toBe(100)
  })
})
