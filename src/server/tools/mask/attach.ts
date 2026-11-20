import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'
import { MASK_LIMIT } from '@/core/tools/mask/masks'

import { editMaskFileName, editRecordDir, editVersionRef } from '../../edits/edit-files'
import { syncRecordEditSummary } from '../../edits/record-summary'
import { HttpError } from '../../errors'
import { writeFileAtomic } from '../../fs/atomic-file'
import { removeOwnedFile } from '../../fs/json-file'
import { readEditStack, saveEditStack } from '../../repos/edit-stacks'
import { withLock } from '../../sync/lock'
import { resolveSource, rootVersion, type SourceImage } from '../source'
import { encodeMaskPng, readMaskPng } from './image'

export interface AttachMasksParams {
  recordId: string
  versionId: string | null
  masks: Buffer[]
}

export interface AttachMasksResult {
  maskRefs: string[]
}

interface DecodeMasksParams {
  masks: Buffer[]
  source: SourceImage
}

async function decodeMasks(params: DecodeMasksParams): Promise<Uint8Array[]> {
  const { masks, source } = params

  return Promise.all(
    masks.map(async (mask) => {
      const image = await readMaskPng(mask)

      if (image.width !== source.width || image.height !== source.height) {
        throw new HttpError(400, 'Mask size does not match the image')
      }

      return new Uint8Array(image.data)
    }),
  )
}

interface FindTargetParams {
  stack: EditStack
  source: SourceImage
  versionId: string | null
}

function findTarget(params: FindTargetParams): EditVersion | undefined {
  const { stack, source, versionId } = params

  const exact = stack.versions.find((version) => {
    return version.id === versionId
  })

  if (!isNil(exact)) {
    return exact
  }

  if (!isNil(source.parentVersionId)) {
    const parent = stack.versions.find((version) => {
      return version.id === source.parentVersionId
    })

    if (!isNil(parent)) {
      return parent
    }
  }

  return (
    stack.versions.find((version) => {
      return isNil(version.parentId)
    }) ?? stack.versions[0]
  )
}

interface WriteMasksParams {
  recordId: string
  source: SourceImage
  target: EditVersion
  masks: Uint8Array[]
}

async function writeMasks(params: WriteMasksParams): Promise<string[]> {
  const { recordId, source, target, masks } = params
  const dir = editRecordDir(recordId)

  const files = await Promise.all(
    masks.map(async (mask, index) => {
      const name = editMaskFileName({ versionId: target.id, index, ext: 'png' })
      const png = await encodeMaskPng({ mask, width: source.width, height: source.height })

      return { name, png, ref: editVersionRef({ recordId, name }) }
    }),
  )

  const names = new Set(
    files.map((file) => {
      return file.name
    }),
  )

  await fs.mkdir(dir, { recursive: true })

  for (const file of files) {
    await writeFileAtomic(path.join(dir, file.name), file.png)
  }

  for (const ref of target.masks ?? []) {
    const name = path.basename(ref)

    if (!names.has(name)) {
      await removeOwnedFile(path.join(dir, name))
    }
  }

  return files.map((file) => {
    return file.ref
  })
}

interface StoreMasksParams {
  recordId: string
  versionId: string | null
  source: SourceImage
  masks: Uint8Array[]
}

async function storeMasks(params: StoreMasksParams): Promise<string[]> {
  const { recordId, versionId, source, masks } = params
  const stack = await readEditStack(recordId)

  if (isNil(stack)) {
    const root = rootVersion(source)
    const maskRefs = await writeMasks({ recordId, source, target: root, masks })

    await saveEditStack({
      recordId,
      coverId: root.id,
      versions: [{ ...root, masks: maskRefs }],
    })

    return maskRefs
  }

  const target = findTarget({ stack, source, versionId })

  if (isNil(target)) {
    throw new HttpError(404, 'Edit version not found')
  }

  const maskRefs = await writeMasks({ recordId, source, target, masks })
  const version: EditVersion = { ...target, masks: maskRefs }

  const versions = stack.versions.map((entry) => {
    if (entry.id !== target.id) {
      return entry
    }

    return version
  })

  await saveEditStack({ ...stack, versions })

  return maskRefs
}

/**
 * Stores the mask set on the version it was drawn on. Adds no version.
 */
export async function attachMasksToVersion(params: AttachMasksParams): Promise<AttachMasksResult> {
  const { recordId, versionId, masks } = params

  if (masks.length > MASK_LIMIT) {
    throw new HttpError(400, `At most ${MASK_LIMIT} masks can be stored`)
  }

  const source = await resolveSource({
    recordKind: 'image',
    recordId,
    outputId: versionId ?? undefined,
  })

  const decoded = await decodeMasks({ masks, source })

  const maskRefs = await withLock(recordId, () => {
    return storeMasks({ recordId, versionId, source, masks: decoded })
  })

  await syncRecordEditSummary(recordId)

  return { maskRefs }
}
