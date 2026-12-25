import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import { versionById } from '@/core/edits/version-tree'
import { displayNameOf } from '@/core/record-source'
import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'
import type { SoundMixResult, SoundTarget } from '@/core/sound-mix/api'
import type { VersionSound } from '@/core/sound-mix/mix'

import { syncRecordEditSummary } from '../edits/record-summary'
import { HttpError } from '../errors'
import { editRecordDir, editVersionFileName, editVersionRef, removeEditRef } from '../fs/edit-files'
import { copyAtomic } from '../fs/export-files'
import { resolveMediaRef } from '../fs/media-ref'
import { originalVersion } from '../jobs/tool-item-build'
import { readEditStackStrict, saveEditStack } from '../repos/edit-stacks'
import { loadGeneration } from '../repos/generations'
import { withLock } from '../sync/lock'
import { resolveSource, type SourceVideo } from '../tools/video/source'
import { relinkUploads } from './linked-uploads'
import type { MixedFile, MixTarget } from './types'

/** Null only when the video has no versions. Nothing is changed when that is not certain. */
async function versionsOf(recordId: string): Promise<EditStack | null> {
  try {
    return await readEditStackStrict(recordId)
  } catch (error) {
    console.error('[unplatform-ai] the versions can not be read', recordId, error)

    throw new HttpError(500, 'The versions of this item can not be read. Nothing was changed')
  }
}

async function pathOf(ref: string): Promise<string> {
  return (await resolveMediaRef(ref.split('/'))).absolutePath
}

/** The file a version had before its sound was mixed, or the one it still has. */
function originalRefOf(version: EditVersion): string {
  return version.sound?.original ?? version.file
}

interface ShownVideo {
  source: SourceVideo

  /** Ref of the file the new sound is made from. */
  originalRef: string
}

/**
 * The version that was on screen when the work began. A tool can add versions meanwhile, so
 * neither the cover nor the id alone is enough: it must still have the same original.
 */
function shownVersion(stack: EditStack, shown: ShownVideo): EditVersion {
  const { source, originalRef } = shown

  const version = stack.versions.find((entry) => {
    const isSame = isNil(source.parentVersionId) || entry.id === source.parentVersionId

    return isSame && originalRefOf(entry) === originalRef
  })

  if (isNil(version)) {
    throw new HttpError(409, 'This version has changed. Open it again')
  }

  return version
}

interface VersionChange {
  shown: ShownVideo
  signal: AbortSignal
  patch: (version: EditVersion) => EditVersion
}

/**
 * Changes the version in its place and returns it as it was. A video without versions gets its
 * first one, which stays invisible until there is a second. Nothing can stop it after the write.
 */
async function commitVersion(change: VersionChange): Promise<EditVersion> {
  const { shown, signal, patch } = change
  const { recordId } = shown.source

  return withLock(recordId, async () => {
    if (isNil(await loadGeneration(recordId))) {
      throw new HttpError(404, 'This video was deleted')
    }

    const root = originalVersion({ source: shown.source })
    const current = await versionsOf(recordId)
    const stack: EditStack = current ?? { recordId, coverId: root.id, versions: [root] }
    const version = shownVersion(stack, shown)

    const next = patch(version)

    const versions = stack.versions.map((entry) => {
      const kept = entry.id === version.id ? next : entry

      return kept
    })

    signal.throwIfAborted()
    await saveEditStack({ ...stack, versions })

    return version
  })
}

/**
 * Everything that follows a change. The change itself is saved by now, so a problem here is
 * reported and repaired at the next start, and never makes the save look failed.
 */
async function followChange(recordId: string, before: EditVersion): Promise<SoundMixResult> {
  try {
    await syncRecordEditSummary(recordId)

    if (!(await relinkUploads(recordId))) {
      return { isComplete: false }
    }

    // Only an earlier mix goes. The original is what the next one is made from.
    if (!isNil(before.sound)) {
      await removeEditRef(recordId, before.file)
    }

    return { isComplete: true }
  } catch (error) {
    console.warn('[unplatform-ai] the sound is saved, but not everything followed', error)

    return { isComplete: false }
  }
}

async function changeVersion(change: VersionChange): Promise<SoundMixResult> {
  const before = await commitVersion(change)

  return followChange(change.shown.source.recordId, before)
}

/** Also true when nobody can tell. A file too many is swept later, a missing one is gone. */
async function mayBeStored(recordId: string, file: string): Promise<boolean> {
  try {
    const stack = await readEditStackStrict(recordId)

    const isStored = stack?.versions.some((version) => {
      return version.file === file
    })

    return isStored === true
  } catch {
    return true
  }
}

async function saveMix(shown: ShownVideo, mixed: MixedFile): Promise<SoundMixResult> {
  const { recordId } = shown.source
  const { mix, signal } = mixed
  const name = editVersionFileName({ versionId: randomUUID(), ext: path.extname(mixed.file) })
  const file = editVersionRef({ recordId, name })
  const dir = editRecordDir(recordId)

  await fs.mkdir(dir, { recursive: true })

  try {
    await copyAtomic(mixed.file, path.join(dir, name))

    return await changeVersion({
      shown,
      signal,
      patch: (version) => {
        return { ...version, file, sound: { original: originalRefOf(version), mix } }
      },
    })
  } catch (error) {
    if (!(await mayBeStored(recordId, file))) {
      await removeEditRef(recordId, file)
    }

    throw error
  }
}

function restoreSound(shown: ShownVideo, signal: AbortSignal): Promise<SoundMixResult> {
  return changeVersion({
    shown,
    signal,
    patch: ({ sound, ...version }) => {
      return { ...version, file: sound?.original ?? version.file }
    },
  })
}

function savedSound(stack: EditStack | null, source: SourceVideo): VersionSound | undefined {
  return versionById(stack?.versions ?? [], source.parentVersionId ?? '')?.sound
}

/** The version of a History video that is on screen. */
export async function recordMixTarget(target: SoundTarget): Promise<MixTarget> {
  const { recordId, versionId } = target
  const record = await loadGeneration(recordId)

  if (isNil(record)) {
    throw new HttpError(404, 'Record not found')
  }

  const stack = await versionsOf(recordId)

  const source = await resolveSource({
    source: { recordKind: 'video', recordId },
    fromVersionId: versionId,
  })

  // A stale page can name a version of a video that has none any more.
  if (!isNil(versionId) && isNil(source.parentVersionId)) {
    throw new HttpError(409, 'This version has changed. Open it again')
  }

  const sound = savedSound(stack, source)

  const originalRef = sound?.original ?? source.ref
  const shown = { source, originalRef }

  return {
    original: await pathOf(originalRef),
    name: displayNameOf(record),
    mix: sound?.mix ?? null,
    save: (mixed) => {
      return saveMix(shown, mixed)
    },
    restore: (signal) => {
      return restoreSound(shown, signal)
    },
  }
}
