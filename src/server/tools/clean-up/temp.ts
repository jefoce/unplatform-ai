import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'
import { z } from 'zod'

import { HttpError } from '../../errors'
import { writeFileAtomic } from '../../fs/atomic-file'
import { STORAGE_TMP_DIR } from '../../paths'
import { withLock } from '../../sync/lock'
import type { SourceImage } from '../source'

export const CLEAN_UP_TMP_DIR = path.join(STORAGE_TMP_DIR, 'clean-up')
const SESSION_FILE = 'session.json'
const SESSION_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const TOKEN_PATTERN = /^([0-9a-f-]{36})_(\d+)$/

const CleanUpSessionResultSchema = z.object({
  index: z.number().int().nonnegative(),
  file: z.string().min(1),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  hasAlpha: z.boolean(),
  ext: z.string().min(1),
})

const CleanUpSessionSchema = z.object({
  recordId: z.string(),
  sourceUploadId: z.string().nullable().optional(),
  parentVersionId: z.string().nullable(),
  sourceRef: z.string().min(1),
  sourceWidth: z.number().int().positive(),
  sourceHeight: z.number().int().positive(),
  sourceHasAlpha: z.boolean(),
  results: z.array(CleanUpSessionResultSchema),
})

type CleanUpSessionResult = z.infer<typeof CleanUpSessionResultSchema>

/**
 * One editor chain. Results share a session so undo, Apply and Cancel
 * sweep a single folder.
 */
export type CleanUpSession = z.infer<typeof CleanUpSessionSchema>

interface CleanUpToken {
  sessionId: string
  index: number
}

interface StoreResultParams {
  sessionId: string
  data: Buffer
  ext: string
  width: number
  height: number
  hasAlpha: boolean
}

export interface CleanUpWorking {
  sessionId: string
  session: CleanUpSession
  result: CleanUpSessionResult
  file: string
}

interface StoredCleanUpResult {
  token: string
  url: string
}

function sessionDir(sessionId: string): string {
  return path.join(CLEAN_UP_TMP_DIR, sessionId)
}

function parseSession(raw: string): CleanUpSession | null {
  let value: unknown

  try {
    value = JSON.parse(raw)
  } catch {
    return null
  }

  const parsed = CleanUpSessionSchema.safeParse(value)

  if (!parsed.success) {
    return null
  }

  return parsed.data
}

/**
 * Reads and validates one session file. A corrupt file is a miss.
 */
async function readCleanUpSession(sessionId: string): Promise<CleanUpSession | null> {
  const raw = await fs
    .readFile(path.join(sessionDir(sessionId), SESSION_FILE), 'utf8')
    .catch(() => {
      return null
    })

  if (isNil(raw)) {
    return null
  }

  return parseSession(raw)
}

export async function writeCleanUpSession(
  sessionId: string,
  session: CleanUpSession,
): Promise<void> {
  const dir = sessionDir(sessionId)

  await fs.mkdir(dir, { recursive: true })
  await writeFileAtomic(path.join(dir, SESSION_FILE), JSON.stringify(session))
}

export function sessionSourceOf(source: SourceImage): Omit<CleanUpSession, 'results'> {
  return {
    recordId: source.recordId,
    sourceUploadId: source.uploadId ?? null,
    parentVersionId: source.parentVersionId,
    sourceRef: source.ref,
    sourceWidth: source.width,
    sourceHeight: source.height,
    sourceHasAlpha: source.hasAlpha,
  }
}

export function cleanUpSourceOfSession(session: CleanUpSession): SourceImage {
  return {
    recordId: session.recordId,
    file: '',
    ref: session.sourceRef,
    width: session.sourceWidth,
    height: session.sourceHeight,
    hasAlpha: session.sourceHasAlpha,
    parentVersionId: session.parentVersionId,
  }
}

function parseCleanUpToken(token: string): CleanUpToken | null {
  const match = TOKEN_PATTERN.exec(token)

  if (isNil(match)) {
    return null
  }

  const sessionId = match[1] ?? ''
  const index = Number(match[2])

  if (!Number.isInteger(index) || index < 0) {
    return null
  }

  return { sessionId, index }
}

function tokenOf(sessionId: string, index: number): string {
  return `${sessionId}_${String(index)}`
}

function cleanUpWorkingUrl(token: string): string {
  return `/api/tools/clean-up/preview?token=${encodeURIComponent(token)}`
}

/**
 * Writes one preview result and records it in the session.
 */
export async function storeCleanUpResult(params: StoreResultParams): Promise<StoredCleanUpResult> {
  const { sessionId, data, ext, width, height, hasAlpha } = params

  const index = await withLock(`clean-up-temp:${sessionId}`, async () => {
    const session = await readCleanUpSession(sessionId)

    if (isNil(session)) {
      throw new HttpError(404, 'Preview session not found')
    }

    const nextIndex = session.results.length
    const file = `result-${String(nextIndex)}.${ext}`

    await fs.writeFile(path.join(sessionDir(sessionId), file), data)

    await writeCleanUpSession(sessionId, {
      ...session,
      results: [...session.results, { index: nextIndex, file, width, height, hasAlpha, ext }],
    })

    return nextIndex
  })

  const token = tokenOf(sessionId, index)

  return { token, url: cleanUpWorkingUrl(token) }
}

/**
 * Resolves a working file for a preview token, or null when the
 * session or result is gone.
 */
export async function readCleanUpWorking(token: string): Promise<CleanUpWorking | null> {
  const parsed = parseCleanUpToken(token)

  if (isNil(parsed)) {
    return null
  }

  const session = await readCleanUpSession(parsed.sessionId)

  if (isNil(session)) {
    return null
  }

  const result = session.results.find((entry) => {
    return entry.index === parsed.index
  })

  if (isNil(result) || path.basename(result.file) !== result.file) {
    return null
  }

  return {
    sessionId: parsed.sessionId,
    session,
    result,
    file: path.join(sessionDir(parsed.sessionId), result.file),
  }
}

async function removeDir(dir: string): Promise<void> {
  const entries = await fs.readdir(dir).catch(() => {
    return []
  })

  await Promise.all(
    entries.map((name) => {
      return fs.unlink(path.join(dir, name)).catch(() => {})
    }),
  )

  await fs.rmdir(dir).catch(() => {})
}

/**
 * Removes one session folder, file by file, so no recursive delete runs.
 */
export async function removeCleanUpSession(sessionId: string): Promise<void> {
  if (!SESSION_ID_PATTERN.test(sessionId)) {
    return
  }

  await removeDir(sessionDir(sessionId))
}

/**
 * Removes every leftover preview folder at boot.
 */
export async function sweepCleanUpTemps(): Promise<number> {
  const entries = await fs.readdir(CLEAN_UP_TMP_DIR, { withFileTypes: true }).catch(() => {
    return []
  })

  let removed = 0

  for (const entry of entries) {
    if (!entry.isDirectory()) {
      continue
    }

    try {
      await removeDir(path.join(CLEAN_UP_TMP_DIR, entry.name))
      removed += 1
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        console.warn(`[unplatform-ai] clean up temp cleanup failed for ${entry.name}`, error)
      }
    }
  }

  return removed
}
