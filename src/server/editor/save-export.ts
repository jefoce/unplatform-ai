import 'server-only'

import path from 'node:path'

import { isNil } from 'lodash-es'

import type { ExportEntry } from '@/core/api/export'
import type { EditorSaveReply } from '@/core/editor/api'

import { HttpError } from '../errors'
import { copyAtomic, copyExclusive } from '../fs/export-files'
import { consumeExportPath } from '../services/export-tokens'
import { getSystem } from '../system'
import { exportFile } from './export-jobs'

/** Null when the save dialog did not grant this path. The webview can't write anywhere else. */
export async function saveExportFile(jobId: string, target: string): Promise<ExportEntry | null> {
  const { file } = exportFile(jobId)

  if (!path.isAbsolute(target)) {
    throw new HttpError(400, 'Path must be absolute')
  }

  if (path.extname(target).toLowerCase() !== path.extname(file)) {
    throw new HttpError(400, `Only ${path.extname(file)} files`)
  }

  if (!consumeExportPath(target)) {
    return null
  }

  await copyAtomic(file, target)

  return { saved: target }
}

async function copyToPicked(file: string, picked: string): Promise<void> {
  const ext = path.extname(file)

  if (path.extname(picked).toLowerCase() === ext) {
    await copyAtomic(file, picked)

    return
  }

  // The dialog asked about the name without its extension, so this one may not be replaced.
  const target = `${picked}${ext}`

  if (!(await copyExclusive(file, target))) {
    throw new HttpError(409, `${path.basename(target)} already exists. Pick another name`)
  }
}

function copyProblem(error: unknown): Error {
  if (error instanceof HttpError) {
    return error
  }

  if ((error as NodeJS.ErrnoException).code === 'ENOSPC') {
    return new HttpError(507, 'The disk is full. Free some space or pick another place')
  }

  console.warn('[unplatform-ai] export copy failed', error)

  return new HttpError(400, 'The app cannot write to that location. Pick another one')
}

/** Asks where the file goes and copies it there. Nothing is saved when the dialog is cancelled. */
export async function saveExportWithDialog(jobId: string): Promise<EditorSaveReply> {
  const { name } = exportFile(jobId)
  const picked = await getSystem().chooseSavePath({ prompt: 'Save the export', name })

  if (isNil(picked)) {
    return { isSaved: false }
  }

  // The dialog can stay open for minutes, and newer exports push old files out.
  const { file } = exportFile(jobId)

  try {
    await copyToPicked(file, picked)
  } catch (error) {
    throw copyProblem(error)
  }

  return { isSaved: true }
}
