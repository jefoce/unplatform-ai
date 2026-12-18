import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil, isString } from 'lodash-es'

import { EDIT_STACK_FILE_NAME } from '@/core/edits/edit-stack-types'
import { isNonEmptyString, isRecord } from '@/core/guards'
import { UploadItemSchema } from '@/core/schemas/upload-item'

import {
  EDITS_DIR,
  FOLDERS_FILE,
  IMAGES_DIR,
  LEGACY_DOWNLOADS_DIR,
  TOOLS_DIR,
  UPLOADS_DIR,
  VIDEOS_DIR,
} from '../paths'
import { renameOrKeepExisting } from './atomic-file'
import { listJsonFileNames, writeJsonAtomic } from './json-file'
import { resolveLinkedUploadFile } from './upload-link-file'

interface DownloadsRepairResult {
  uploads: number
  records: number
}

/**
 * Rewrites paths that point under the old downloads folder to the videos folder.
 * Re-points a linked upload's symlink. Never deletes a file.
 */
export async function repairDownloadsPaths(): Promise<DownloadsRepairResult> {
  const uploads = await repairUploads()
  const records = await repairFolders()

  const [tools, images, edits] = await Promise.all([
    repairJsonDir(TOOLS_DIR),
    repairJsonDir(IMAGES_DIR),
    repairEditStacks(),
  ])

  return { uploads, records: records + tools + images + edits }
}

/**
 * An upload's target and its symlink are repaired together.
 * Missing videos are skipped.
 */
async function repairUploads(): Promise<number> {
  const names = await listJsonFileNames(UPLOADS_DIR)

  let repaired = 0

  for (const name of names) {
    const file = path.join(UPLOADS_DIR, name)
    const raw = await readRawJson(file)

    if (!isRecord(raw) || !isString(raw.target) || !isLegacyPath(raw.target)) {
      continue
    }

    const target = await repairedUploadTarget(raw)

    if (!(await exists(target))) {
      continue
    }

    if (raw.linkMode === 'symlink' && isString(raw.ext)) {
      await repointUploadSymlink({ id: name.slice(0, -'.json'.length), ext: raw.ext, target })
    }

    const rewritten = rewriteValue({ ...raw, target })

    if (rewritten.changed === 0 && target === raw.target) {
      continue
    }

    await writeJsonAtomic({ file, data: rewritten.value, opts: { mode: 0o600 } })
    repaired += 1
  }

  return repaired
}

/**
 * Prefers the dedicated file behind an app-owned upload id.
 * Falls back to the videos path that replaces the legacy downloads folder.
 */
async function repairedUploadTarget(raw: Record<string, unknown>): Promise<string> {
  const parsed = UploadItemSchema.safeParse(raw)

  if (
    parsed.success &&
    parsed.data.source === 'link' &&
    isNonEmptyString(parsed.data.sourceRecordId)
  ) {
    const resolved = await resolveLinkedUploadFile(parsed.data)

    if (!isNil(resolved) && (await exists(resolved))) {
      return resolved
    }
  }

  return rewriteLegacyPath(String(raw.target))
}

interface RepointUploadParams {
  id: string
  ext: string
  target: string
}

async function repointUploadSymlink(params: RepointUploadParams): Promise<void> {
  const { id, ext, target } = params
  const media = path.join(UPLOADS_DIR, `${id}${ext}`)
  const temp = `${media}.tmp-${randomUUID()}`

  try {
    await fs.symlink(target, temp, 'file')
    await renameOrKeepExisting(temp, media)
  } catch (error) {
    await fs.unlink(temp).catch(() => {})
    console.warn(`[unplatform-ai] could not repoint upload symlink ${id}`, error)
  }
}

async function repairFolders(): Promise<number> {
  const raw = await readRawJson(FOLDERS_FILE)

  if (isNil(raw)) {
    return 0
  }

  const rewritten = rewriteValue(raw)

  if (rewritten.changed === 0) {
    return 0
  }

  await writeJsonAtomic({ file: FOLDERS_FILE, data: rewritten.value })

  return 1
}

async function repairJsonDir(dir: string): Promise<number> {
  const names = await listJsonFileNames(dir)

  let repaired = 0

  for (const name of names) {
    const file = path.join(dir, name)
    const raw = await readRawJson(file)
    const rewritten = rewriteValue(raw)

    if (rewritten.changed === 0) {
      continue
    }

    await writeJsonAtomic({ file, data: rewritten.value })
    repaired += 1
  }

  return repaired
}

async function repairEditStacks(): Promise<number> {
  const entries = await fs.readdir(EDITS_DIR, { withFileTypes: true }).catch(() => {
    return []
  })

  let repaired = 0

  for (const entry of entries) {
    if (!entry.isDirectory()) {
      continue
    }

    const file = path.join(EDITS_DIR, entry.name, EDIT_STACK_FILE_NAME)
    const raw = await readRawJson(file)
    const rewritten = rewriteValue(raw)

    if (rewritten.changed === 0) {
      continue
    }

    await writeJsonAtomic({ file, data: rewritten.value })
    repaired += 1
  }

  return repaired
}

/**
 * Reads a json file as raw data.
 * Missing or invalid files are left untouched.
 */
async function readRawJson(file: string): Promise<unknown> {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'))
  } catch {
    return null
  }
}

interface RewriteResult {
  value: unknown
  changed: number
}

/**
 * Rewrites every legacy downloads path inside a parsed json value.
 */
function rewriteValue(value: unknown): RewriteResult {
  if (isString(value)) {
    if (isLegacyPath(value)) {
      return { value: rewriteLegacyPath(value), changed: 1 }
    }

    return { value, changed: 0 }
  }

  if (Array.isArray(value)) {
    let changed = 0

    for (let index = 0; index < value.length; index += 1) {
      const entry = rewriteValue(value[index])

      value[index] = entry.value
      changed += entry.changed
    }

    return { value, changed }
  }

  if (isRecord(value)) {
    let changed = 0

    for (const key of Object.keys(value)) {
      const entry = rewriteValue(value[key])

      value[key] = entry.value
      changed += entry.changed
    }

    return { value, changed }
  }

  return { value, changed: 0 }
}

async function exists(file: string): Promise<boolean> {
  try {
    await fs.stat(file)

    return true
  } catch {
    return false
  }
}

const LEGACY_DOWNLOADS_REF = 'downloads'

/**
 * Edit stacks store relative refs, records store absolute paths.
 */
function isLegacyPath(value: string): boolean {
  if (value === LEGACY_DOWNLOADS_DIR || value.startsWith(`${LEGACY_DOWNLOADS_DIR}${path.sep}`)) {
    return true
  }

  return value === LEGACY_DOWNLOADS_REF || value.startsWith(`${LEGACY_DOWNLOADS_REF}/`)
}

function rewriteLegacyPath(value: string): string {
  if (value.startsWith(LEGACY_DOWNLOADS_DIR)) {
    return path.join(VIDEOS_DIR, value.slice(LEGACY_DOWNLOADS_DIR.length))
  }

  if (value === LEGACY_DOWNLOADS_REF) {
    return 'videos'
  }

  return `videos/${value.slice(LEGACY_DOWNLOADS_REF.length + 1)}`
}
