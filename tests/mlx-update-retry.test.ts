import { execFileSync } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { MLX_ENDPOINT_ID } from '@/core/endpoints'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import { statusLabel } from '@/features/history/status/status-tone'
import { processRecord } from '@/server/jobs/poll-record'
import { mlxEngineDir } from '@/server/mlx/engine'
import { createInstalledModel } from '@/server/mlx/installed-models'
import { keepFinishedJob, mlxJobFile } from '@/server/mlx/job-files'
import { installMlxEngine, startMlx, stopMlx } from '@/server/mlx/service'
import { mlxSystemEndpoint } from '@/server/mlx/system-endpoint'
import { ENGINES_DIR, VIDEOS_DIR } from '@/server/paths'
import { getGeneration, saveGeneration } from '@/server/repos/generations'

import { mlxModelFor } from './helpers/mlx-model'
import { required } from './helpers/required'
import { storedRecord } from './helpers/stored-record'

const ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
const JOB = '99999999-9999-4999-8999-999999999999'
const CLIP = path.join(process.cwd(), 'tests/fixtures/media/sample.mp4')
const OLD_ENGINE = path.join(ENGINES_DIR, 'mlx', '0.0.1')
const isMac = process.platform === 'darwin' && process.arch === 'arm64'

const site = vi.hoisted(() => {
  return { archive: null as string | null }
})

vi.mock('@/server/mlx/engine-archive', () => {
  return {
    engineArchiveOf: () => {
      if (site.archive === null) {
        return Promise.reject(new Error('The site is down'))
      }

      return Promise.resolve(site.archive)
    },
  }
})

vi.mock('@/server/mlx/stay-awake', () => {
  return {
    stayAwake: () => {
      return doNothing
    },
  }
})

function doNothing(): void {}

/** An engine archive whose Python answers the check, and does nothing else. */
async function packEngine(): Promise<string> {
  const dir = path.join(ENGINES_DIR, 'packed')
  const python = path.join(dir, 'python/bin/python3.12')
  const archive = path.join(ENGINES_DIR, 'engine.tar.gz')

  await fs.mkdir(path.dirname(python), { recursive: true })
  await fs.writeFile(python, `#!/bin/sh\necho '{"type":"checked"}'\n`, { mode: 0o755 })
  await fs.writeFile(path.join(dir, 'worker.py'), '')
  execFileSync('/usr/bin/tar', ['-czf', archive, '-C', dir, '.'])

  return archive
}

async function poll(): Promise<GenerationRecord> {
  await processRecord(required(await getGeneration(ID), 'record'))

  return required(await getGeneration(ID), 'record')
}

beforeAll(async () => {
  const now = new Date().toISOString()

  await fs.mkdir(OLD_ENGINE, { recursive: true })
  await fs.mkdir(VIDEOS_DIR, { recursive: true })
  await createInstalledModel({ ...mlxModelFor('Lightricks/LTX-2.5'), id: 'ltx' })

  const job = { id: JOB, model: 'ltx', kind: 'video', seed: 7 } as const

  await fs.mkdir(path.dirname(mlxJobFile(job)), { recursive: true })
  await fs.copyFile(CLIP, mlxJobFile(job))
  await keepFinishedJob({ ...job, createdAt: now, startedAt: now, finishedAt: now })

  const stored = storedRecord(ID, {
    createdAt: now,
    status: 'in_progress',
    provider: 'custom',
    source: {
      kind: 'custom',
      instanceId: MLX_ENDPOINT_ID,
      badge: null,
      presetTitle: 'LTX-2.5',
      workflowName: null,
      endpointLabel: null,
      local: true,
    },
    job: { id: JOB, submittedAt: now },
  })

  await saveGeneration({
    ...stored,
    input: { ...stored.input, presetId: 'custom.mlx.ltx' },
  })
})

afterAll(() => {
  stopMlx()
})

describe.skipIf(!isMac)('a finished clip while the engine update fails', () => {
  it('says so, and lands in History after a second try', async () => {
    await startMlx()

    await vi.waitFor(() => {
      expect(mlxSystemEndpoint.update).toBe('failed')
    })

    expect(statusLabel(await poll())).toBe('MLX update failed')
    expect(await fs.readdir(path.dirname(OLD_ENGINE))).toContain('0.0.1')

    site.archive = await packEngine()
    installMlxEngine()
    expect(statusLabel(await poll())).toBe('Warming up MLX')

    await vi.waitFor(() => {
      expect(mlxSystemEndpoint).toMatchObject({ update: 'none', isEnabled: true })
    }, 10_000)

    expect(await fs.readdir(path.dirname(OLD_ENGINE))).toEqual([path.basename(mlxEngineDir())])

    await vi.waitFor(async () => {
      const now = await poll()

      expect([now.status, now.error]).toEqual(['completed', undefined])
    }, 10_000)

    const saved = await fs.readFile(path.join(VIDEOS_DIR, `${ID}.mp4`))

    expect(saved.equals(await fs.readFile(CLIP))).toBe(true)
  })
})
