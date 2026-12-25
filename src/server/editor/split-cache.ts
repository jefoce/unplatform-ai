import 'server-only'

import { createHash } from 'node:crypto'
import path from 'node:path'

import { isNil, map } from 'lodash-es'
import { z } from 'zod'

import type { SoundPart } from '@/core/editor/split-edits'
import { SPLIT_INFO, type SplitKind } from '@/core/editor/split-kinds'

import { readJson, writeJsonAtomic } from '../fs/json-file'
import { STORAGE_ROOT } from '../paths'
import { hashPathCached } from '../uploads/upload-hash'
import { sourcePath } from './projects'

const SPLITS_DIR = path.join(/*turbopackIgnore: true*/ STORAGE_ROOT, 'editor', 'splits')

/** Raise it when the same model starts to give other parts. */
const SPLIT_VERSION = 1

/** Most stretches remembered of one file. The oldest goes first. */
const SPLITS_KEPT = 20

/** Two stretches this close are the same one. Less than a sample block, more than rounding. */
const SLACK_SEC = 0.01

const SavedPartSchema = z.object({ label: z.string(), sourceRef: z.string() })

const SavedSplitSchema = z.object({
  fromSec: z.number(),
  lengthSec: z.number(),
  parts: z.array(SavedPartSchema),
})

type SavedSplit = z.infer<typeof SavedSplitSchema>

const SplitFileSchema = z.object({ splits: z.array(SavedSplitSchema) })

/** `key` names the sound, see `splitKey`. The rest is in seconds of that sound. */
export interface SplitStretch {
  key: string
  fromSec: number
  lengthSec: number
}

/** Made from the content, so a copy, a link or a renamed file finds the same parts. */
export async function splitKey(source: string, kind: SplitKind): Promise<string> {
  const { modelFile } = SPLIT_INFO[kind]
  const id = `${SPLIT_VERSION}:${kind}:${modelFile}:${await hashPathCached(source)}`

  return createHash('sha1').update(id).digest('hex')
}

function splitFile(key: string): string {
  return path.join(SPLITS_DIR, `${key}.json`)
}

function covers(split: SavedSplit, stretch: SplitStretch): boolean {
  const { fromSec, lengthSec } = stretch

  return (
    split.fromSec <= fromSec + SLACK_SEC &&
    split.fromSec + split.lengthSec >= fromSec + lengthSec - SLACK_SEC
  )
}

/** A part can be deleted in Uploads like any other file. */
async function isWhole(split: SavedSplit): Promise<boolean> {
  const files = await Promise.all(map(split.parts, 'sourceRef').map(sourcePath))

  return files.every((file) => {
    return !isNil(file)
  })
}

async function savedSplits(file: string): Promise<SavedSplit[]> {
  const saved = await readJson(file, SplitFileSchema)

  return saved?.splits ?? []
}

/** Parts of an earlier split that hold this stretch. Null when it was never split. */
export async function findSplit(stretch: SplitStretch): Promise<SoundPart[] | null> {
  for (const split of await savedSplits(splitFile(stretch.key))) {
    if (covers(split, stretch) && (await isWhole(split))) {
      return split.parts.map((part) => {
        return {
          ...part,
          startSec: Math.max(0, stretch.fromSec - split.fromSec),
          durationSec: split.lengthSec,
        }
      })
    }
  }

  return null
}

/** Remembers a split. It lives next to the projects, because working it out again is slow. */
export async function rememberSplit(stretch: SplitStretch, parts: SoundPart[]): Promise<void> {
  const file = splitFile(stretch.key)
  const { fromSec, lengthSec } = stretch

  const split = {
    fromSec,
    lengthSec,
    parts: parts.map(({ label, sourceRef }) => {
      return { label, sourceRef }
    }),
  }

  const others = (await savedSplits(file)).filter((other) => {
    return !covers(split, { ...stretch, ...other })
  })

  await writeJsonAtomic({ file, data: { splits: [split, ...others].slice(0, SPLITS_KEPT) } })
}
