import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil, omit } from 'lodash-es'

import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'
import type { UploadItem } from '@/core/schemas/upload-item'

import { commitFile } from '../fs/atomic-file'
import { removeOwnedFile } from '../fs/json-file'
import type { KeptEdits } from '../fs/temp-sweep'
import { resolveLinkedUploadFile } from '../fs/upload-link-file'
import { tempSuffix, uploadPaths } from '../paths'
import { readEditStackStrict } from '../repos/edit-stacks'
import { loadUploadRecordStrict, updateUpload } from '../repos/upload-record'
import { withLock } from '../sync/lock'
import { forgetUpload, rememberUpload } from '../uploads/upload-hash'
import { linkOrCopy } from '../uploads/upload-link'
import { listLinks } from './link-list'

type UploadPatch = (upload: UploadItem) => UploadItem

/** Null only when the upload is gone. A record that can not be read is no reason to go on. */
async function changeUpload(id: string, patch: UploadPatch): Promise<UploadItem | null> {
  const saved = await updateUpload(id, patch)

  if (isNil(saved) && !isNil(await loadUploadRecordStrict(id))) {
    throw new Error(`Upload ${id} could not be changed`)
  }

  return saved
}

/**
 * Marks the link, replaces its file, then clears the mark together with the new target. A stop
 * at any point leaves the mark, so the next relink starts over whatever the target says.
 */
async function relink(upload: UploadItem, file: string): Promise<void> {
  const { id, ext, sizeBytes } = upload
  const { media } = uploadPaths(id, ext)
  const { size } = await fs.stat(file)

  const marked = await changeUpload(id, (current) => {
    return { ...current, isRelinking: true }
  })

  if (isNil(marked)) {
    return
  }

  const temp = `${media}${tempSuffix()}`
  const linkMode = await linkOrCopy(file, temp)

  await commitFile({ temp, target: media })

  const saved = await changeUpload(id, (current) => {
    return { ...omit(current, ['sha256', 'isRelinking']), target: file, linkMode, sizeBytes: size }
  })

  // Deleted just now, so the file that was put back belongs to nobody.
  if (isNil(saved)) {
    await removeOwnedFile(media)

    return
  }

  forgetUpload({ id, size: sizeBytes })
  rememberUpload({ id, size })
}

interface LinkFiles {
  target: string | undefined

  /** File the version has now. */
  file: string
}

/**
 * True when a link has to follow its version: the version has a mixed sound, or the link still
 * points at an earlier mix. Every other link is left as it was made.
 */
function isStale(stack: EditStack, link: LinkFiles): boolean {
  const target = path.basename(link.target ?? '')
  const name = path.basename(link.file)

  if (target === name) {
    return false
  }

  const isMixed = stack.versions.some((version) => {
    return !isNil(version.sound) && path.basename(version.file) === name
  })

  const isKnown = stack.versions.some((version) => {
    return path.basename(version.file) === target
  })

  return isMixed || !isKnown
}

/** Version a link shows: the one it names, else the cover. Null when it was deleted. */
function linkedVersion(stack: EditStack, upload: UploadItem): EditVersion | null {
  const wanted = upload.refVersionId ?? stack.coverId

  const version = stack.versions.find((entry) => {
    return (entry.id === wanted || entry.toolId === wanted) && entry.status === 'completed'
  })

  return version ?? null
}

/**
 * One link. Reads everything itself, so a late repair can not bring an older file back. It only
 * returns when the link is right or gone for sure. Anything it can not tell throws.
 */
async function followVersion(recordId: string, id: string): Promise<void> {
  const upload = await loadUploadRecordStrict(id)

  if (isNil(upload)) {
    return
  }

  const stack = await readEditStackStrict(recordId)

  if (isNil(stack) || isNil(linkedVersion(stack, upload))) {
    return
  }

  const file = await resolveLinkedUploadFile(upload)

  if (isNil(file)) {
    throw new Error(`No file for upload ${id}`)
  }

  if (upload.isRelinking === true || isStale(stack, { target: upload.target, file })) {
    await relink(upload, file)
  }
}

/** False when at least one link is not known to be right. */
async function followAll(recordId: string, ids: readonly string[]): Promise<boolean> {
  let isComplete = true

  for (const id of ids) {
    try {
      await followVersion(recordId, id)
    } catch (error) {
      isComplete = false
      console.warn('[unplatform-ai] a link did not follow its video', id, error)
    }
  }

  return isComplete
}

/**
 * References and timeline clips are links to a version. They follow it to its new file.
 * Safe to run at any time and as often as needed. False when a link may not have followed, and
 * then the file it had must stay.
 */
export async function relinkUploads(recordId: string): Promise<boolean> {
  return withLock(`links:${recordId}`, async () => {
    const { byRecord, isComplete } = await listLinks()
    const hasFollowed = await followAll(recordId, byRecord.get(recordId) ?? [])

    return hasFollowed && isComplete
  })
}

/**
 * Finishes what a failed or interrupted relink left. The answer goes to the cleanup of unused
 * files, which must not touch a record whose links may still point at one of them.
 */
export async function repairLinkedUploads(): Promise<KeptEdits> {
  const { byRecord, isComplete } = await listLinks()
  const unresolved = new Set<string>()

  for (const [recordId, ids] of byRecord) {
    const hasFollowed = await withLock(`links:${recordId}`, () => {
      return followAll(recordId, ids)
    })

    if (!hasFollowed) {
      unresolved.add(recordId)
    }
  }

  if (!isComplete) {
    return 'all'
  }

  return unresolved
}
