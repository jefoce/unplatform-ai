import { createHash } from 'node:crypto'
import { mkdtempSync } from 'node:fs'
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { MlxInstalledModel } from '@/core/mlx/installed-model'
import { modelViewOf, startModelDownload, stopModelDownload } from '@/server/mlx/model-download'

import { MLX_MODEL } from './helpers/mlx-model'

const FILE = 'weights.safetensors'
const WHOLE = 'abcdefgh'

const site = vi.hoisted(() => {
  return { dir: '', answers: [] as (() => Promise<Response>)[], starts: [] as number[] }
})

vi.mock('node:timers/promises', () => {
  return {
    setTimeout: () => {
      return Promise.resolve()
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

vi.mock('@/server/mlx/model-file', () => {
  return {
    downloadError: (_repo: string, status: number) => {
      return `status ${status}`
    },
    openModelFile: (params: { start: number }) => {
      site.starts.push(params.start)
      const answer = site.answers.shift()

      return answer?.() ?? Promise.reject(new Error('offline'))
    },
  }
})

vi.mock('@/server/mlx/installed-models', () => {
  return {
    modelFilePath: (id: string, file: string) => {
      return path.join(site.dir, id, file)
    },
    modelFilesDir: () => {
      return site.dir
    },
    patchInstalledModel: () => {
      return Promise.resolve()
    },
  }
})

function modelOf(id: string): MlxInstalledModel {
  return {
    ...MLX_MODEL,
    id,
    installedAt: null,
    files: [{ path: FILE, bytes: WHOLE.length, sha256: null }],
  }
}

function doNothing(): void {}

/** A 206 holds the end of the file, as a site answers a range. */
function part(text: string, status = 200): () => Promise<Response> {
  const headers = new Headers()

  if (status === 206) {
    const start = WHOLE.length - text.length

    headers.set('content-range', `bytes ${start}-${WHOLE.length - 1}/${WHOLE.length}`)
  }

  return () => {
    return Promise.resolve(new Response(text, { status, headers }))
  }
}

function never(): Promise<Response> {
  return new Promise(() => {})
}

/** Resolves when the download ended, with its last state. */
async function finish(model: MlxInstalledModel) {
  const onInstalled = vi.fn()

  startModelDownload(model, onInstalled)

  await vi.waitFor(async () => {
    const { state } = await modelViewOf(model)

    expect(onInstalled.mock.calls.length > 0 || state === 'failed').toBe(true)
  })

  return { view: await modelViewOf(model), isInstalled: onInstalled.mock.calls.length > 0 }
}

beforeEach(() => {
  site.dir = mkdtempSync(path.join(os.tmpdir(), 'mlx-download-'))
  site.answers = []
  site.starts = []
})

afterEach(async () => {
  await rm(site.dir, { recursive: true, force: true })
})

describe('model download', () => {
  it('goes on by itself where a lost connection stopped', async () => {
    site.answers = [
      part('abc'),
      () => {
        return Promise.reject(new Error('lost'))
      },
      part('defgh', 206),
    ]

    const { isInstalled } = await finish(modelOf('a'))

    expect(isInstalled).toBe(true)
    expect(site.starts).toEqual([0, 3, 3])
    expect(await readFile(path.join(site.dir, 'a', FILE), 'utf8')).toBe(WHOLE)
  })

  it('gives up after several tries without a byte, and keeps what is there', async () => {
    await mkdir(path.join(site.dir, 'b'))
    await writeFile(path.join(site.dir, 'b', `${FILE}.part`), 'abc')

    const { view } = await finish(modelOf('b'))

    expect(view.error).toContain('Resume to go on')
    expect(site.starts.length).toBeLessThan(10)
    expect((await stat(path.join(site.dir, 'b', `${FILE}.part`))).size).toBe(3)
  })

  it('never asks again after a no', async () => {
    site.answers = [part('', 403)]
    const { view } = await finish(modelOf('c'))

    expect(view.error).toBe('status 403')
    expect(site.starts).toHaveLength(1)
  })

  it('stops a site that sends more than the file has', async () => {
    site.answers = [part(`${WHOLE}more`)]
    const { view } = await finish(modelOf('f'))

    expect(view.error).toContain('more than the file')
    expect(site.starts).toHaveLength(1)
  })

  it('never adds a part from another place in the file', async () => {
    const wrong = new Response('zzzzz', {
      status: 206,
      headers: { 'content-range': 'bytes 0-4/8' },
    })

    site.answers = [
      part('abc'),
      () => {
        return Promise.resolve(wrong)
      },
      part('defgh', 206),
    ]

    const { isInstalled } = await finish(modelOf('g'))

    expect(isInstalled).toBe(true)
    expect(await readFile(path.join(site.dir, 'g', FILE), 'utf8')).toBe(WHOLE)
  })

  it('reads a file that was there before, and replaces a damaged one', async () => {
    const sha256 = createHash('sha256').update(WHOLE).digest('hex')
    const files = [{ path: FILE, bytes: WHOLE.length, sha256 }]

    for (const [id, text] of [
      ['good', WHOLE],
      ['damaged', 'abcdefgX'],
    ] as const) {
      await mkdir(path.join(site.dir, id))
      await writeFile(path.join(site.dir, id, FILE), text)
    }

    expect((await finish({ ...modelOf('good'), files })).isInstalled).toBe(true)
    expect(site.starts).toEqual([])

    site.answers = [part(WHOLE)]
    expect((await finish({ ...modelOf('damaged'), files })).isInstalled).toBe(true)
    expect(site.starts).toEqual([0])
    expect(await readFile(path.join(site.dir, 'damaged', FILE), 'utf8')).toBe(WHOLE)
  })

  it('pauses a waiting download at once, and a new start is not lost', async () => {
    const [first, second] = [modelOf('d'), modelOf('e')]

    site.answers = [never]
    startModelDownload(first, doNothing)
    startModelDownload(second, doNothing)
    await stopModelDownload('e')
    expect((await modelViewOf(second)).state).toBe('paused')

    startModelDownload(second, doNothing)
    expect((await modelViewOf(second)).state).toBe('queued')
  })
})
