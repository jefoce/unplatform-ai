import 'server-only'

import fs from 'node:fs/promises'

import { isNil } from 'lodash-es'

import { demoFilePath, matchGeneration } from '../../demo/fixtures'
import { globalState } from '../../global-state'

const fixtureJobs = globalState<Map<string, string>>('mockFixtureJobs', () => {
  return new Map()
})

interface RememberVideoFixtureParams {
  jobId: string
  presetId: string
  prompt: string
}

/**
 * Remembers the recorded output for a job when the fixtures file matches it.
 */
export function rememberVideoFixture(params: RememberVideoFixtureParams): void {
  const { jobId, presetId, prompt } = params
  const match = matchGeneration({ kind: 'video', presetId, prompt })

  if (!isNil(match?.output.video)) {
    fixtureJobs.set(jobId, match.output.video)
  }
}

/**
 * Bytes of the recorded output for a job, or null when none matched.
 */
export async function readVideoFixture(jobId: string): Promise<Buffer | null> {
  const relative = fixtureJobs.get(jobId)

  if (isNil(relative)) {
    return null
  }

  const file = demoFilePath(relative)

  if (isNil(file)) {
    return null
  }

  return fs.readFile(file)
}
