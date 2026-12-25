import 'server-only'

import { createHash } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil, range, sortBy, sumBy } from 'lodash-es'

import { EDITOR_TITLE_CACHE_MAX_BYTES, EDITOR_TITLE_MAX_EDGE } from '@/core/editor/limits'
import type { TitleList } from '@/core/editor/title-lists'

import { HttpError } from '../errors'
import { globalState } from '../global-state'
import { STORAGE_TMP_DIR } from '../paths'

const TITLES_DIR = path.join(/*turbopackIgnore: true*/ STORAGE_TMP_DIR, 'editor-titles')
const KEEP_MS = 24 * 60 * 60 * 1000
const SWEEP_MS = 60 * 60 * 1000

/** With a full cache it looks more often, but not on every picture. */
const FULL_SWEEP_MS = 10_000

/** Younger pictures may belong to an export that is about to start. */
const IN_USE_MS = 30 * 60 * 1000

function pictureFile(name: string): string {
  return path.join(TITLES_DIR, `${name}.png`)
}

interface KeptPicture {
  file: string
  bytes: number
  mtimeMs: number
}

async function keptPictures(): Promise<KeptPicture[]> {
  const kept: KeptPicture[] = []

  for (const entry of await fs.readdir(TITLES_DIR)) {
    const file = path.join(TITLES_DIR, entry)

    const stats = await fs.stat(file).catch(() => {
      return null
    })

    if (!isNil(stats)) {
      kept.push({ file, bytes: stats.size, mtimeMs: stats.mtimeMs })
    }
  }

  return sortBy(kept, 'mtimeMs')
}

/** Bytes on disk since the last look, and when that was. */
const cache = globalState('editorTitleCache', () => {
  return { bytes: 0, sweptAt: 0 }
})

/** Removes pictures after a day, and earlier when they need too much room. */
async function sweep(now: number): Promise<void> {
  const kept = await keptPictures()

  let bytes = sumBy(kept, 'bytes')

  cache.sweptAt = now

  for (const picture of kept) {
    const age = now - picture.mtimeMs
    const isTooMuch = bytes > EDITOR_TITLE_CACHE_MAX_BYTES && age > IN_USE_MS

    if (age > KEEP_MS || isTooMuch) {
      await fs.rm(picture.file, { force: true })
      bytes -= picture.bytes
    }
  }

  cache.bytes = bytes
}

async function makeRoom(bytes: number): Promise<void> {
  const now = Date.now()
  const isFull = cache.bytes + bytes > EDITOR_TITLE_CACHE_MAX_BYTES

  if (now - cache.sweptAt > SWEEP_MS || (isFull && now - cache.sweptAt > FULL_SWEEP_MS)) {
    await sweep(now)
  }

  if (cache.bytes + bytes > EDITOR_TITLE_CACHE_MAX_BYTES) {
    throw new HttpError(507, 'The moving titles need too much disk space. Shorten them')
  }
}

const PNG_START = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

/** The first block of a PNG holds its size, always at the same place. */
const HEADER_BYTES = 33

/** Refuses anything that is not a picture the editor could have drawn, before it is stored. */
function assertTitlePng(png: Buffer): void {
  const isPng =
    png.length > HEADER_BYTES &&
    png.subarray(0, PNG_START.length).equals(PNG_START) &&
    png.toString('latin1', 12, 16) === 'IHDR'

  if (!isPng) {
    throw new HttpError(415, 'A title picture must be a PNG')
  }

  const sides = [png.readUInt32BE(16), png.readUInt32BE(20)]

  const isSizeWrong = sides.some((side) => {
    return side < 1 || side > EDITOR_TITLE_MAX_EDGE
  })

  if (isSizeWrong) {
    throw new HttpError(413, `A title picture can be ${EDITOR_TITLE_MAX_EDGE} pixels wide and high`)
  }
}

/** Keeps a drawn title for a day. It is named after its content, so nothing is stored twice. */
export async function saveTitlePicture(png: Buffer): Promise<string> {
  assertTitlePng(png)

  const name = createHash('sha1').update(png).digest('hex')

  await fs.mkdir(TITLES_DIR, { recursive: true, mode: 0o700 })
  await makeRoom(png.length)
  cache.bytes += png.length
  await fs.writeFile(pictureFile(name), png, { mode: 0o600 })

  return name
}

export interface TitleFile {
  path: string

  /** First clip frame of a numbered list. Null for one picture that stays. */
  listFrom: number | null
}

/** A second name for the same file where the disk allows it, else a copy. */
async function linkFile(source: string, target: string): Promise<void> {
  try {
    await fs.link(source, target)
  } catch {
    await fs.copyFile(source, target)
  }
}

interface TitleFileParams {
  list: TitleList

  /** Folder of its own for the numbered files. */
  dir: string
}

async function assertKept(names: string[]): Promise<void> {
  for (const name of names) {
    try {
      await fs.access(pictureFile(name))
    } catch {
      throw new HttpError(410, 'A title picture is gone')
    }
  }
}

/** What ffmpeg reads for one title: a still picture, or one file per frame. */
export async function titleFile(params: TitleFileParams): Promise<TitleFile> {
  const { list, dir } = params
  const { names, runs, fromFrame } = list
  const files = names.map(pictureFile)
  const [first] = files

  await assertKept(names)

  if (isNil(first)) {
    throw new HttpError(400, 'A title has no picture')
  }

  if (files.length === 1) {
    return { path: first, listFrom: null }
  }

  await fs.mkdir(dir, { recursive: true, mode: 0o700 })

  let next = 0

  for (const { at, frames } of runs) {
    for (const place of range(next, next + frames)) {
      await linkFile(files[at] ?? first, path.join(dir, `${String(place).padStart(6, '0')}.png`))
    }

    next += frames
  }

  return { path: path.join(dir.replaceAll('%', '%%'), '%06d.png'), listFrom: fromFrame }
}
