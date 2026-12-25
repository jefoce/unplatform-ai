import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil, range } from 'lodash-es'

import { FFMPEG_TIMEOUTS } from '@/core/constants'
import type { SplitBody } from '@/core/editor/api'
import { stereoSteps } from '@/core/editor/export-sound'
import { giveRestToLast, SoundJoiner } from '@/core/editor/sound-joiner'
import type { SoundPart } from '@/core/editor/split-edits'
import { SPLIT_INFO, type SplitKind } from '@/core/editor/split-kinds'

import { HttpError } from '../errors'
import { removeTempDir } from '../fs/temp-dir'
import { runFfmpeg } from '../media/ffmpeg'
import { STORAGE_TMP_DIR } from '../paths'
import { withSplitter } from '../tools/split-sound/engine'
import { removeUnreferencedUploads } from '../uploads/upload-cleanup'
import { createStagedUpload } from '../uploads/upload-staged'
import type { EventRun } from './event-stream'
import { sourcePath } from './projects'
import { soundModelLimiter } from './sound-model-limiter'
import { probeSource } from './source-probe'
import { findSplit, rememberSplit, splitKey, type SplitStretch } from './split-cache'
import { readStereo, WavWriter } from './wav-file'

/** What both models expect. */
const RATE = 44_100
const CHANNELS = 2

interface SplitParams extends EventRun {
  body: SplitBody
  source: string
  isMono: boolean
  dir: string
}

/** Only the part of the source the clip plays. */
async function cutSound(params: SplitParams): Promise<string> {
  const { body, source, isMono, dir, signal } = params
  const target = path.join(dir, 'original.wav')

  await runFfmpeg({
    args: [
      ...['-ss', String(body.fromSec), '-t', String(body.lengthSec), '-i', source],
      ...['-vn', '-sn', '-map', '0:a:0', '-af', stereoSteps(isMono).join(',')],
      ...['-ac', String(CHANNELS), '-ar', String(RATE)],
      // Without this the header grows by a text block and the samples start later.
      ...['-map_metadata', '-1', '-fflags', '+bitexact', '-c:a', 'pcm_s16le', '-y', target],
    ],
    timeoutMs: FFMPEG_TIMEOUTS.videoEncode,
    signal,
  })

  return target
}

async function writeParts(params: SplitParams, files: string[]): Promise<void> {
  const { body, signal, onProgress } = params
  const { samples, overlap, parts } = SPLIT_INFO[body.kind]
  const original = await fs.open(await cutSound(params), 'r')

  const writers = await Promise.all(
    files.map((file) => {
      return WavWriter.open(file, RATE)
    }),
  )

  try {
    const total = Math.round(body.lengthSec * RATE)
    const stride = samples - overlap
    const runs = Math.max(1, Math.ceil((total - overlap) / stride))
    const joiner = new SoundJoiner({ channels: parts.length * CHANNELS, overlap })

    await withSplitter({ kind: body.kind, signal }, async (split) => {
      for (const run of range(runs)) {
        const fromSample = run * stride
        const isLast = run === runs - 1
        const mix = await readStereo({ file: original, fromSample, count: samples })
        const found = await split(mix.slice())

        giveRestToLast(found, mix)

        const done = joiner.add(found, isLast)
        const wanted = Math.min(done[0]?.length ?? 0, total - fromSample)

        for (const [index, writer] of writers.entries()) {
          const left = done[index * CHANNELS]?.subarray(0, wanted)
          const right = done[index * CHANNELS + 1]?.subarray(0, wanted)

          if (!isNil(left) && !isNil(right)) {
            await writer.write(left, right)
          }
        }

        onProgress(((run + 1) / runs) * 100)
      }
    })
  } finally {
    await original.close()

    for (const writer of writers) {
      await writer.close()
    }
  }
}

/**
 * Saves the parts as uploads, all or none. Half a set would lie around in Uploads
 * without a clip that uses it.
 */
async function savePartFiles(params: SplitParams, files: string[]): Promise<SoundPart[]> {
  const { body, signal } = params
  const saved: SoundPart[] = []
  const added: string[] = []

  try {
    for (const [index, part] of SPLIT_INFO[body.kind].parts.entries()) {
      signal.throwIfAborted()

      const originalName = `${body.name.slice(0, 80)} - ${part}.wav`

      const { upload, isNew } = await createStagedUpload({
        temp: files[index] ?? '',
        originalName,
      })

      const { id } = upload

      // The same sound may have been there before. That one is not ours to remove.
      if (isNew) {
        added.push(id)
      }

      saved.push({
        label: part,
        sourceRef: `uploads/${id}`,
        startSec: 0,
        durationSec: body.lengthSec,
      })
    }

    signal.throwIfAborted()
  } catch (error) {
    await removeUnreferencedUploads(added)

    throw error
  }

  return saved
}

async function runSplit(params: SplitParams): Promise<SoundPart[]> {
  const files = SPLIT_INFO[params.body.kind].parts.map((part) => {
    return path.join(params.dir, `${part}.wav`)
  })

  await writeParts(params, files)

  return savePartFiles(params, files)
}

type SplitRequest = Omit<SplitParams, 'source' | 'isMono' | 'dir'>

async function splitInTempDir(params: Omit<SplitParams, 'dir'>): Promise<SoundPart[]> {
  const dir = path.join(STORAGE_TMP_DIR, `editor-split-${randomUUID()}`)

  await fs.mkdir(dir, { recursive: true, mode: 0o700 })

  try {
    return await runSplit({ ...params, dir })
  } finally {
    await removeTempDir(dir)
  }
}

interface SplitSource {
  source: string
  kind: SplitKind
  stretch: SplitStretch
}

/** A file that changed during the split must not find the parts of its earlier sound. */
async function rememberUnchanged(split: SplitSource, parts: SoundPart[]): Promise<void> {
  const { source, kind, stretch } = split

  if ((await splitKey(source, kind)) === stretch.key) {
    await rememberSplit(stretch, parts)
  }
}

/**
 * Splits the sound a clip plays into parts and saves each one as an upload.
 * A stretch that was split before is answered from its saved parts.
 */
export async function splitFile(source: string, params: SplitRequest): Promise<SoundPart[]> {
  const { body, signal } = params
  const { kind, fromSec, lengthSec } = body
  const { hasAudio, isMono } = await probeSource(source)

  if (!hasAudio) {
    throw new HttpError(415, 'This file has no sound')
  }

  const key = await splitKey(source, kind)
  const stretch = { key, fromSec, lengthSec }
  const saved = await findSplit(stretch)

  if (!isNil(saved)) {
    return saved
  }

  return soundModelLimiter.run(async () => {
    signal.throwIfAborted()

    // The split this one waited for may have been the same.
    const fresh = await findSplit(stretch)

    if (!isNil(fresh)) {
      return fresh
    }

    const parts = await splitInTempDir({ ...params, source, isMono })

    await rememberUnchanged({ source, kind, stretch }, parts).catch((error: unknown) => {
      console.warn('[unplatform-ai] the split was not remembered', error)
    })

    return parts
  })
}

export async function splitSound(ref: string, params: SplitRequest): Promise<SoundPart[]> {
  const source = await sourcePath(ref)

  if (isNil(source)) {
    throw new HttpError(404, 'Source file is missing')
  }

  return splitFile(source, params)
}
