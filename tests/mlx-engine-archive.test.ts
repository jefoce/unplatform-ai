import { createHash } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { MLX_ENGINE_RELEASE } from '@/core/mlx/engine-release'
import { MODEL_DOWNLOAD_HOSTS } from '@/core/models/model-schema'
import { engineArchiveOf } from '@/server/mlx/engine-archive'

const SCRIPTS = 'scripts/mlx'
const BODY = Buffer.from('engine archive bytes')
const URL_TEXT = 'https://github.com/owner/engine/releases/download/v1.0.0/engine-1.0.0.tar.gz'

const RELEASE = {
  version: '1.0.0',
  archiveUrl: URL_TEXT,
  archiveBytes: BODY.byteLength,
  archiveSha256: createHash('sha256').update(BODY).digest('hex'),
  workerSha256: 'a'.repeat(64),
}

let dir = ''

function partFile(): string {
  return path.join(dir, 'engine.part')
}

/** A release host that knows ranges, and records what was asked. */
function hostOf(body: Buffer, asked: (string | null)[]): typeof fetch {
  return (_url, init) => {
    const range = new Headers(init?.headers).get('range')
    const start = Number(range?.match(/\d+/)?.[0] ?? 0)
    const isPartial = start > 0
    const status = isPartial ? 206 : 200

    asked.push(range)

    return Promise.resolve(new Response(new Uint8Array(body.subarray(start)), { status }))
  }
}

describe('mlx engine archive', () => {
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mlx-engine-'))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('downloads the release and checks its hash', async () => {
    const fetcher = hostOf(BODY, [])
    const file = await engineArchiveOf({ release: RELEASE, part: partFile(), fetcher })

    expect(await fs.readFile(file)).toEqual(BODY)
  })

  it('goes on from a broken download', async () => {
    const asked: (string | null)[] = []

    await fs.writeFile(partFile(), BODY.subarray(0, 7))
    await engineArchiveOf({ release: RELEASE, part: partFile(), fetcher: hostOf(BODY, asked) })

    expect(asked).toEqual(['bytes=7-'])
    expect(await fs.readFile(partFile())).toEqual(BODY)
  })

  it('refuses a file that is not the pinned one, and removes it', async () => {
    const other = Buffer.from(
      BODY.map((byte) => {
        return byte + 1
      }),
    )

    const params = { release: RELEASE, part: partFile(), fetcher: hostOf(other, []) }

    await expect(engineArchiveOf(params)).rejects.toThrow('damaged')
    await expect(fs.stat(partFile())).rejects.toThrow('ENOENT')
  })

  it('does not ask again for a file that is not there', async () => {
    const fetcher = vi.fn(() => {
      return Promise.resolve(new Response('no', { status: 404 }))
    })

    const params = { release: RELEASE, part: partFile(), fetcher }

    await expect(engineArchiveOf(params)).rejects.toThrow('404')
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
})

describe('mlx engine release', () => {
  it('belongs to the worker files in this repo', async () => {
    const names = (await fs.readdir(SCRIPTS)).filter((name) => {
      return name.endsWith('.py')
    })

    const hash = createHash('sha256')

    for (const name of names.toSorted()) {
      hash.update(await fs.readFile(path.join(SCRIPTS, name)))
    }

    // Changed a worker file? Raise the version in engine-release.json and run pack-bundle.sh.
    expect(hash.digest('hex')).toBe(MLX_ENGINE_RELEASE.workerSha256)
  })

  it('names a versioned file on an allowed host once it is published', () => {
    const { archiveUrl, version } = MLX_ENGINE_RELEASE
    const url = new URL(archiveUrl ?? URL_TEXT)
    const expected = archiveUrl === null ? '1.0.0' : version

    expect(MODEL_DOWNLOAD_HOSTS).toContain(url.hostname)
    expect(url.pathname).toContain(expected)
  })
})
