import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { isNonEmptyString } from '@/core/guards'

const envRoot = process.env.STORAGE_ROOT?.trim()
const defaultRoot = path.join(os.homedir(), '.unplatform-ai')

/**
 * Same root for browser and desktop.
 * STORAGE_ROOT overrides it (tests, custom setups).
 */
export const STORAGE_ROOT = storageRoot()

/**
 * Installed engine packs and their download cache.
 */
export const ENGINES_DIR = path.join(STORAGE_ROOT, 'engines')

/**
 * Runtime overlays built beside the installed packs.
 */
export const RUNTIME_DIR = path.join(STORAGE_ROOT, 'runtime')

/**
 * Stored file refs always use forward slashes, even when built with win32 paths.
 */
export function toPosixRef(file: string): string {
  return file.replaceAll('\\', '/')
}

function storageRoot(): string {
  if (!isNonEmptyString(envRoot)) {
    return defaultRoot
  }

  return path.resolve(envRoot)
}

const LOGS_DIR = path.join(/*turbopackIgnore: true*/ STORAGE_ROOT, 'logs')

export const LOCK_FILE = path.join(/*turbopackIgnore: true*/ STORAGE_ROOT, 'server.lock')
export const VIDEOS_DIR = path.join(/*turbopackIgnore: true*/ STORAGE_ROOT, 'videos')
export const LEGACY_DOWNLOADS_DIR = path.join(/*turbopackIgnore: true*/ STORAGE_ROOT, 'downloads')
export const IMAGES_DIR = path.join(/*turbopackIgnore: true*/ STORAGE_ROOT, 'images')
export const UPLOADS_DIR = path.join(/*turbopackIgnore: true*/ STORAGE_ROOT, 'uploads')

/**
 * Scratch files for uploads and probes.
 * Never served.
 */
export const STORAGE_TMP_DIR = path.join(/*turbopackIgnore: true*/ STORAGE_ROOT, 'tmp')
export const DATA_DIR = path.join(/*turbopackIgnore: true*/ STORAGE_ROOT, 'data')
export const TOOLS_DIR = path.join(/*turbopackIgnore: true*/ STORAGE_ROOT, 'tools')
export const MODELS_DIR = path.join(/*turbopackIgnore: true*/ STORAGE_ROOT, 'models')
export const SCENES_DIR = path.join(/*turbopackIgnore: true*/ STORAGE_ROOT, 'scenes')
export const EDITS_DIR = path.join(/*turbopackIgnore: true*/ STORAGE_ROOT, 'edits')

/** Settings of graded versions, one file per version id. */
export const GRADES_DIR = path.join(/*turbopackIgnore: true*/ STORAGE_ROOT, 'grades')

/** Looks the user saved. */
export const GRADE_LOOKS_DIR = path.join(/*turbopackIgnore: true*/ STORAGE_ROOT, 'grade-looks')

export const CACHE_DIR = path.join(/*turbopackIgnore: true*/ STORAGE_ROOT, '.cache')
export const THUMBS_DIR = path.join(/*turbopackIgnore: true*/ STORAGE_ROOT, '.cache', 'thumbs')
export const COMPAT_DIR = path.join(/*turbopackIgnore: true*/ STORAGE_ROOT, '.cache', 'compat')
export const FOLDERS_FILE = path.join(DATA_DIR, 'folders.json')
export const CLEANUP_QUEUE_FILE = path.join(DATA_DIR, 'cleanup-queue.json')
export const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json')

export interface DownloadPaths {
  json: string
  video: string
  preview: string
  part: string
}

export interface UploadPaths {
  media: string
  json: string
}

export async function ensureDirs(): Promise<void> {
  await fs.mkdir(STORAGE_ROOT, { recursive: true, mode: 0o700 })
  await fs.chmod(STORAGE_ROOT, 0o700)

  await Promise.all(
    [
      VIDEOS_DIR,
      IMAGES_DIR,
      UPLOADS_DIR,
      TOOLS_DIR,
      MODELS_DIR,
      EDITS_DIR,
      GRADES_DIR,
      GRADE_LOOKS_DIR,
      SCENES_DIR,
      DATA_DIR,
      THUMBS_DIR,
      COMPAT_DIR,
      LOGS_DIR,
      STORAGE_TMP_DIR,
    ].map(async (dir) => {
      await fs.mkdir(dir, { recursive: true, mode: 0o700 })
      await fs.chmod(dir, 0o700)
    }),
  )
}

export function downloadPaths(id: string): DownloadPaths {
  const base = path.join(VIDEOS_DIR, id)

  return {
    json: `${base}.json`,
    video: `${base}.mp4`,
    preview: `${base}.preview.webp`,
    part: `${base}.mp4.part`,
  }
}

export function uploadPaths(id: string, ext: string): UploadPaths {
  const base = path.join(UPLOADS_DIR, id)

  return { media: `${base}${ext}`, json: `${base}.json` }
}

export function imageRecordPath(id: string): string {
  return path.join(IMAGES_DIR, `${id}.json`)
}

export function toolRecordPath(id: string): string {
  return path.join(TOOLS_DIR, `${id}.json`)
}

export function sceneRecordPath(id: string): string {
  return path.join(SCENES_DIR, `${id}.json`)
}

interface ImageFileParams {
  id: string
  index: number
  ext: string
}

export function imageOutputPath(params: ImageFileParams): string {
  const { id, index, ext } = params

  return path.join(IMAGES_DIR, `${id}-${index}${ext}`)
}

export function imageTempPath(params: ImageFileParams): string {
  const { id, index, ext } = params

  return path.join(IMAGES_DIR, `${id}-${index}.tmp-${ext}`)
}

/**
 * Suffix for an in-flight file.
 * Every sweep deletes a name that contains it.
 */
export function tempSuffix(): string {
  return `.tmp-${randomUUID()}`
}

/**
 * Matches current temp names.
 * Also matches the legacy `.tmp.` marker until those files age out.
 */
export function isTempName(name: string): boolean {
  return name.includes('.tmp-') || name.includes('.tmp.')
}
