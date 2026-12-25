import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import type { SoundPart } from '@/core/editor/split-edits'
import { MIX_SPLIT, type SoundMix } from '@/core/sound-mix/mix'
import { type MixPart, mixPlan } from '@/core/sound-mix/mix-args'

import type { EventRun } from '../editor/event-stream'
import { runExport } from '../editor/export-run'
import { assertFfmpegCan } from '../editor/ffmpeg-abilities'
import { sourcePath } from '../editor/projects'
import { probeSource } from '../editor/source-probe'
import { splitFile } from '../editor/split-sound'
import { HttpError } from '../errors'
import { removeTempDir } from '../fs/temp-dir'
import { STORAGE_TMP_DIR } from '../paths'
import type { MixTarget } from './types'

/** Share of the progress bar the split takes. It is by far the slower half. */
const SPLIT_SHARE = 0.9

/** Longest sound one split takes. */
const MIX_MAX_SEC = 3600

interface MixParams extends EventRun {
  target: MixTarget
  mix: SoundMix
}

interface SplitParams extends EventRun {
  target: MixTarget
}

/** The parts of the whole original. The first call splits, later ones find the saved files. */
export async function splitTarget(params: SplitParams): Promise<SoundPart[]> {
  const { target, signal, onProgress } = params
  const { durationSec } = await probeSource(target.original)

  if (isNil(durationSec) || durationSec <= 0 || durationSec > MIX_MAX_SEC) {
    throw new HttpError(415, 'Works on files of up to one hour')
  }

  return splitFile(target.original, {
    signal,
    onProgress,
    body: { kind: MIX_SPLIT, fromSec: 0, lengthSec: durationSec, name: target.name },
  })
}

async function partFiles(params: MixParams): Promise<MixPart[]> {
  const { target, signal, onProgress } = params

  const parts = await splitTarget({
    target,
    signal,
    onProgress: (percent) => {
      onProgress(percent * SPLIT_SHARE)
    },
  })

  return Promise.all(
    parts.map(async ({ sourceRef, startSec }) => {
      const file = await sourcePath(sourceRef)

      if (isNil(file)) {
        throw new HttpError(404, 'A part of the split sound is missing')
      }

      return { file, startSec }
    }),
  )
}

interface MixFileParams extends MixParams {
  dir: string
}

async function mixFile(params: MixFileParams): Promise<string> {
  const { target, mix, dir, signal, onProgress } = params
  const { original } = target
  const parts = await partFiles(params)
  const { durationSec, videoCodec } = await probeSource(original)
  const outPath = path.join(dir, 'mix.mp4')

  const { args, filters } = mixPlan({
    source: original,
    videoCodec,
    durationSec: durationSec ?? 0,
    parts,
    mix,
    outPath,
  })

  await assertFfmpegCan({ filters, format: 'mp4' })

  await runExport({
    args,
    durationSec: durationSec ?? 0,
    signal,
    onProgress: (percent) => {
      onProgress(SPLIT_SHARE * 100 + percent * (1 - SPLIT_SHARE))
    },
  })

  return outPath
}

/** Renders the mix and hands the file over before it is cleaned up. */
export async function withMix<T>(
  params: MixParams,
  store: (file: string) => Promise<T>,
): Promise<T> {
  const dir = path.join(STORAGE_TMP_DIR, `sound-mix-${randomUUID()}`)

  await fs.mkdir(dir, { recursive: true, mode: 0o700 })

  try {
    const file = await mixFile({ ...params, dir })

    params.signal.throwIfAborted()

    return await store(file)
  } finally {
    await removeTempDir(dir)
  }
}
