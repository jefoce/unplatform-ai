import 'server-only'

import { constants } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import type { ExportTargetBody } from '@/core/editor/api'
import type { ExportFormat } from '@/core/editor/export-settings'
import { typedFileName } from '@/core/media/file-names'

import { HttpError } from '../errors'
import { copyAtomic } from '../fs/export-files'
import { consumeExportPath, rememberExportPath } from '../services/export-tokens'
import { getSystem } from '../system'

const NOT_WRITABLE = 'The app cannot write to that location. Pick another one'

function canAccess(target: string, mode: number): Promise<boolean> {
  return fs.access(target, mode).then(
    () => {
      return true
    },
    () => {
      return false
    },
  )
}

/** Better to know now than after an hour of rendering. */
async function assertWritable(target: string): Promise<void> {
  if (!(await canAccess(path.dirname(target), constants.W_OK))) {
    throw new HttpError(400, NOT_WRITABLE)
  }
}

function hasExtension(target: string, format: ExportFormat): boolean {
  return path.extname(target).toLowerCase() === `.${format}`
}

/** Opens the save dialog of the system. Null when it was cancelled. */
export async function chooseExportTarget(body: ExportTargetBody): Promise<string | null> {
  const { name, format } = body

  const picked = await getSystem().chooseSavePath({
    prompt: 'Save the export as',
    name: `${typedFileName(name)}.${format}`,
  })

  if (isNil(picked)) {
    return null
  }

  let target = picked

  if (!hasExtension(picked, format)) {
    target = `${picked}.${format}`

    // The dialog asked about the name without its extension, so this one may not be replaced.
    if (await canAccess(target, constants.F_OK)) {
      throw new HttpError(409, `${path.basename(target)} already exists. Pick another name`)
    }
  }

  await assertWritable(target)
  rememberExportPath(target)

  return target
}

/** Only a path that a save dialog returned gets through. The page can't write anywhere else. */
export async function claimExportTarget(target: string, format: ExportFormat): Promise<void> {
  if (!path.isAbsolute(target)) {
    throw new HttpError(400, 'Path must be absolute')
  }

  if (!hasExtension(target, format)) {
    throw new HttpError(400, `Only .${format} files`)
  }

  if (!consumeExportPath(target)) {
    throw new HttpError(403, 'Pick the place for the file again')
  }

  await assertWritable(target)
}

/** Copies a finished file to its place, with an error a person can act on. */
export async function copyToTarget(file: string, target: string): Promise<void> {
  try {
    await copyAtomic(file, target)
  } catch (error) {
    console.warn('[unplatform-ai] export copy failed', error)

    if ((error as NodeJS.ErrnoException).code === 'ENOSPC') {
      throw new HttpError(507, 'The disk is full. Free some space or pick another place')
    }

    throw new HttpError(400, NOT_WRITABLE)
  }
}
