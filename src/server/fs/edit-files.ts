import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { isEmpty, isNil } from 'lodash-es'

import { EDIT_STACK_FILE_NAME } from '@/core/edits/edit-stack-types'
import type { EditVersion } from '@/core/schemas/edit-stack'

import { EDITS_DIR, GRADES_DIR } from '../paths'
import { isOwnedName, removeFile, removeOwnedFile } from './json-file'
import { isUuid } from './media-ref'

export interface EditVersionRefParams {
  recordId: string
  name: string
}

export interface EditFileNameParams {
  versionId: string
  ext: string
}

export interface EditMaskFileNameParams extends EditFileNameParams {
  index: number
}

/**
 * Absolute directory holding one record stack and its files.
 */
export function editRecordDir(recordId: string): string {
  if (!isUuid(recordId)) {
    throw new Error(`Invalid edit record id: ${recordId}`)
  }

  return path.join(EDITS_DIR, recordId)
}

export function editStackPath(recordId: string): string {
  return path.join(editRecordDir(recordId), EDIT_STACK_FILE_NAME)
}

/**
 * Media ref for a file inside one record stack.
 */
export function editVersionRef(params: EditVersionRefParams): string {
  const { recordId, name } = params

  return `edits/${recordId}/${name}`
}

/**
 * Version file name: the uuid is what `removeOwnedFile` recognises.
 */
export function editVersionFileName(params: EditFileNameParams): string {
  const { versionId, ext } = params

  return `${versionId}.${normalizeExt(ext)}`
}

export function editMaskFileName(params: EditMaskFileNameParams): string {
  const { versionId, index, ext } = params

  return `${versionId}-mask-${index}.${normalizeExt(ext)}`
}

/**
 * Settings file of one graded version.
 * It lives outside the edit stack on purpose: 0.6.1 drops unknown stack fields and deletes
 * unknown files beside a stack, so either place would lose it on a rollback.
 */
export function gradeFilePath(versionId: string): string {
  if (!isUuid(versionId)) {
    throw new Error(`Invalid version id: ${versionId}`)
  }

  return path.join(GRADES_DIR, `${versionId}.json`)
}

function normalizeExt(ext: string): string {
  return ext.trim().toLowerCase().replace(/^\./, '')
}

/**
 * Removes the stack json and every app-owned file in the record directory.
 */
export async function removeEditStackFiles(recordId: string): Promise<void> {
  const dir = editRecordDir(recordId)

  const entries = await fs.readdir(dir).catch(() => {
    return []
  })

  for (const entry of entries) {
    if (entry === EDIT_STACK_FILE_NAME) {
      await removeFile(path.join(dir, entry))

      continue
    }

    if (isOwnedName(entry)) {
      await removeOwnedFile(path.join(dir, entry))
    }

    const { name } = path.parse(entry)

    if (isUuid(name)) {
      await removeOwnedFile(gradeFilePath(name))
    }
  }

  const remaining = await fs.readdir(dir).catch(() => {
    return []
  })

  if (isEmpty(remaining)) {
    await fs.rmdir(dir).catch(() => {
      return null
    })
  }
}

/**
 * Removes the files one version owns. Original refs outside `edits/` stay.
 */
export async function removeEditVersionFiles(
  recordId: string,
  version: EditVersion,
): Promise<void> {
  const refs = [version.file, version.sound?.original ?? version.file, ...(version.masks ?? [])]

  if (isUuid(version.id)) {
    await removeOwnedFile(gradeFilePath(version.id))
  }

  for (const ref of refs) {
    await removeEditRef(recordId, ref)
  }
}

/**
 * Removes one file of a record stack. A ref outside its folder stays.
 */
export async function removeEditRef(recordId: string, ref: string): Promise<void> {
  const file = editFilePath(ref, recordId)

  if (!isNil(file)) {
    await removeOwnedFile(file)
  }
}

function editFilePath(ref: string, recordId: string): string | null {
  const prefix = `edits/${recordId}/`

  if (!ref.startsWith(prefix)) {
    return null
  }

  const name = ref.slice(prefix.length)

  if (name !== path.basename(name) || !isOwnedName(name)) {
    return null
  }

  return path.join(editRecordDir(recordId), name)
}
