import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import type { MlxEngineRelease } from '@/core/mlx/engine-release'

import { freeBytesOnDisk } from '../models/disk'
import { sizeOrNull, unlinkIfPresent } from '../models/store'
import { openDownload, writeBody } from '../models/transfer'
import { STORAGE_ROOT } from '../paths'
import { hashFile } from '../storage/hash'
import { RefusedDownloadError, withRetries } from './transfer-retry'

/** Stands in for the release file until one is published. `pack-bundle.sh` writes it. */
const LOCAL_ARCHIVE = path.join(STORAGE_ROOT, 'mlx-bundle.tar.gz')

/** The archive, the unpacked engine, and some room to breathe. */
const SPACE_FACTOR = 5

interface EngineArchiveParams {
  release: MlxEngineRelease

  /** Where a download lands. What is there already is not fetched again. */
  part: string
  fetcher: typeof fetch
}

/** Path of the checked archive. */
export async function engineArchiveOf(params: EngineArchiveParams): Promise<string> {
  const { release, part } = params

  if (isNil(release.archiveUrl)) {
    await assertHash(LOCAL_ARCHIVE, release)

    return LOCAL_ARCHIVE
  }

  await assertSpace(release, path.dirname(part))
  await download({ ...params, url: release.archiveUrl })

  try {
    await assertHash(part, release)
  } catch (error) {
    // Going on from a damaged file would fail again.
    await unlinkIfPresent(part)

    throw error
  }

  return part
}

async function assertHash(file: string, release: MlxEngineRelease): Promise<void> {
  if (isNil(await sizeOrNull(file))) {
    throw new Error('The engine is not published yet. Build it with scripts/mlx/pack-bundle.sh.')
  }

  const digest = await hashFile(file)

  if (digest.sha256Hex !== release.archiveSha256) {
    throw new Error('The engine file is damaged or belongs to another version. Try again.')
  }
}

async function assertSpace(release: MlxEngineRelease, dir: string): Promise<void> {
  await fs.mkdir(dir, { recursive: true, mode: 0o700 })

  const needed = release.archiveBytes * SPACE_FACTOR

  if ((await freeBytesOnDisk(dir)) < needed) {
    throw new Error(`Not enough disk space. The engine needs ${Math.ceil(needed / 1e9)} GB.`)
  }
}

interface DownloadParams extends EngineArchiveParams {
  url: string
}

async function download(params: DownloadParams): Promise<void> {
  const { release, part } = params

  const bytesDone = async () => {
    return (await sizeOrNull(part)) ?? 0
  }

  if ((await bytesDone()) > release.archiveBytes) {
    await unlinkIfPresent(part)
  }

  await withRetries({
    signal: new AbortController().signal,
    bytesDone,
    attempt: async () => {
      const existing = await bytesDone()

      if (existing < release.archiveBytes) {
        await transfer(params, existing)
      }
    },
  })
}

/** One try, from where the last one stopped. */
async function transfer(params: DownloadParams, existing: number): Promise<void> {
  const { release, part, url, fetcher } = params
  const { signal } = new AbortController()
  const response = await openDownload({ url, existing, signal, fetcher })

  if (!response.ok) {
    await response.body?.cancel()

    const text = `The engine download answered ${response.status}.`

    // A busy site gets better by itself. A missing file does not.
    if (response.status >= 500 || response.status === 429) {
      throw new Error(text)
    }

    throw new RefusedDownloadError(text)
  }

  // A server that ignores the range sends the file from the start.
  const isResumed = response.status === 206
  const start = isResumed ? existing : 0

  await writeBody({ response, part, start, bytes: release.archiveBytes, label: 'the engine' })
}
