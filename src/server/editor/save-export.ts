import 'server-only'

import path from 'node:path'

import type { ExportEntry } from '@/core/api/export'

import { HttpError } from '../errors'
import { copyAtomic } from '../fs/export-files'
import { consumeExportPath } from '../services/export-tokens'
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
