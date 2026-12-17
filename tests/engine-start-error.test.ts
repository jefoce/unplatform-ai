import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { HttpError } from '@/server/errors'
import { errorResponse } from '@/server/http'
import { spawnEngine } from '@/server/tools/onnx/engine-process'
import { createInferClient } from '@/server/tools/onnx/infer-client'

const roots: string[] = []

afterEach(async () => {
  vi.restoreAllMocks()

  for (const root of roots.splice(0)) {
    await rm(root, { recursive: true, force: true })
  }
})

describe('engine start failure', () => {
  it('explains a worker that throws during import and logs the record', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'engine-start-'))
    const entry = path.join(root, 'upscale', 'session-worker.mjs')
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})

    roots.push(root)
    await mkdir(path.dirname(entry), { recursive: true })

    await writeFile(
      entry,
      "await new Promise((resolve) => setTimeout(resolve, 50))\nthrow new Error('boom at import')\n",
    )

    const client = createInferClient({
      spawn: () => {
        return spawnEngine(entry, 'record-1')
      },
      tool: 'upscale',
      modelPath: '/models/missing.onnx',
    })

    await expect(
      client.run({ kind: 'rgb', width: 1, height: 1, data: new Uint8Array(3) }),
    ).rejects.toThrow('The engine failed to start. Try again or reinstall.')

    expect(logged).toHaveBeenCalledWith(expect.stringContaining('record-1'))
    expect(logged).toHaveBeenCalledWith(expect.stringContaining('upscale engine failed to start'))
  })

  it('turns a ready worker crash into a handled error', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'engine-exit-'))
    const entry = path.join(root, 'upscale', 'session-worker.mjs')
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})

    roots.push(root)
    await mkdir(path.dirname(entry), { recursive: true })

    await writeFile(
      entry,
      "process.send({ type: 'ready' })\nsetTimeout(() => {\n  process.exit(3)\n}, 50)\n",
    )

    const client = createInferClient({
      spawn: () => {
        return spawnEngine(entry, 'record-2')
      },
      tool: 'upscale',
      modelPath: '/models/missing.onnx',
    })

    const error = await client
      .run({ kind: 'rgb', width: 1, height: 1, data: new Uint8Array(3) })
      .catch((caught: unknown) => {
        return caught
      })

    expect(error).toBeInstanceOf(HttpError)
    expect(errorResponse(error).status).toBe(500)
    expect(logged).not.toHaveBeenCalledWith('[unplatform-ai] unhandled route error', error)
  })
})
