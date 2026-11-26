import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import { renameDir } from '../fs/atomic-file'
import { ModelError } from './errors'
import { findBuiltinModel, listBuiltinModels } from './manifest'
import { folderBytes, modelsRoot, readMarkerAt, removeTree } from './store'

export interface OldModelFile {
  id: string
  bytes: number
}

async function modelFolders(): Promise<string[]> {
  const entries = await fs.readdir(modelsRoot(), { withFileTypes: true }).catch(() => {
    return []
  })

  return entries
    .filter((entry) => {
      return entry.isDirectory()
    })
    .map((entry) => {
      return entry.name
    })
}

function currentModelIds(): Set<string> {
  return new Set(
    listBuiltinModels().map((model) => {
      return model.id
    }),
  )
}

/**
 * Renames an old model folder to the current id when its marker matches.
 * A folder without a matching marker stays for the user to remove.
 */
export async function migrateOldModelFolders(): Promise<void> {
  const root = modelsRoot()
  const currentIds = currentModelIds()

  for (const id of await modelFolders()) {
    if (currentIds.has(id)) {
      continue
    }

    const model = findBuiltinModel(id)

    if (isNil(model) || model.id === id) {
      continue
    }

    const marker = await readMarkerAt(path.join(root, id))

    if (isNil(marker) || marker.archiveSha256 !== model.archiveSha256) {
      continue
    }

    const target = path.join(root, model.id)

    const exists = await fs.stat(target).catch(() => {
      return null
    })

    if (!isNil(exists)) {
      continue
    }

    await renameDir(path.join(root, id), target)
  }
}

export async function listOldModelFiles(): Promise<OldModelFile[]> {
  await migrateOldModelFolders()

  const root = modelsRoot()
  const currentIds = currentModelIds()
  const files: OldModelFile[] = []

  for (const id of await modelFolders()) {
    if (currentIds.has(id)) {
      continue
    }

    files.push({ id, bytes: await folderBytes(path.join(root, id)) })
  }

  return files.sort((left, right) => {
    return left.id.localeCompare(right.id)
  })
}

/**
 * Removes one old model folder after the user asked for it.
 * Current model ids are never removed here.
 */
export async function removeOldModelFile(id: string): Promise<void> {
  if (id !== path.basename(id) || id === '' || currentModelIds().has(id)) {
    throw new ModelError('file', `Not an old model folder: ${id}`)
  }

  const dir = path.join(modelsRoot(), id)

  const stats = await fs.stat(dir).catch(() => {
    return null
  })

  if (isNil(stats) || !stats.isDirectory()) {
    return
  }

  await removeTree(dir)
}
