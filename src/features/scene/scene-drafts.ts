import { isNil, orderBy } from 'lodash-es'
import { z } from 'zod'

import { SCENE_OUTPUTS, type SceneMode } from '@/core/scene/clip'
import { SceneDocumentSchema } from '@/core/scene/scene-document'
import { localKeys, readLocal, removeLocalString, writeLocal } from '@/lib/local-store'
import { STORAGE_KEYS } from '@/lib/storage-keys'

import { claimDraft, type DraftClaim } from './draft-claims'

/** Unsaved work, kept in case the window closes without asking. Every session has its own id. */
const SceneDraftSchema = z.object({
  id: z.uuid(),
  sceneId: z.uuid().nullable(),
  document: SceneDocumentSchema,
  output: z.enum(SCENE_OUTPUTS),
  savedAt: z.number(),
})

export type SceneDraft = z.infer<typeof SceneDraftSchema>

/** One entry per backup, so windows that write at the same time never undo each other. */
const KEY_PREFIX = `${STORAGE_KEYS.sceneDraft}:`

function keyOf(id: string): string {
  return `${KEY_PREFIX}${id}`
}

/** The backup of the open session. Nothing else is ever written or removed for it. */
let held: DraftClaim | null = null

function readDrafts(): SceneDraft[] {
  const drafts = localKeys(KEY_PREFIX).flatMap((key) => {
    const { value } = readLocal(key, SceneDraftSchema)

    if (isNil(value)) {
      return []
    }

    return [value]
  })

  return orderBy(drafts, ['savedAt'], ['desc'])
}

/** Backups of a card, or of new scenes of the same kind, newest first. */
export function draftsOf(sceneId: string | null, mode: SceneMode): SceneDraft[] {
  return readDrafts().filter((draft) => {
    const isSameMode = draft.document.format.mode === mode

    return draft.sceneId === sceneId && (isSameMode || !isNil(sceneId))
  })
}

/**
 * What a session works with: its own claim, and the work it brings back. The claim is
 * null when the browser refuses a lock. Then nothing is backed up, and an edit says so.
 */
export interface OpenDraft {
  claim: DraftClaim | null
  draft: SceneDraft | null

  /** There is work to bring back, but nobody can tell if another window has it open. */
  isBlocked: boolean
}

async function claimOrOwn(id: string): Promise<DraftClaim | null> {
  if (held?.id === id) {
    return held
  }

  return claimDraft(id)
}

/** The newest backup that no other window works on. Throws when that cannot be told. */
export async function claimLeftDraft(
  sceneId: string | null,
  mode: SceneMode,
): Promise<OpenDraft | null> {
  for (const { id } of draftsOf(sceneId, mode)) {
    const claim = await claimOrOwn(id)

    if (isNil(claim)) {
      continue
    }

    // Its window may have saved or discarded it just before.
    const draft = draftsOf(sceneId, mode).find((item) => {
      return item.id === id
    })

    if (draft) {
      return { claim, draft, isBlocked: false }
    }

    dropClaim(claim)
  }

  return null
}

/**
 * A claim for work that has no backup yet. Without a lock there is none: another window
 * could later take the backup for lost work while this one still writes it.
 */
export async function claimNewDraft(isBlocked = false): Promise<OpenDraft> {
  const claim = await claimDraft(crypto.randomUUID()).catch(() => {
    return null
  })

  return { claim, draft: null, isBlocked }
}

/** Gives a claim back that no session uses. */
export function dropClaim(claim: DraftClaim | null): void {
  if (claim !== held) {
    claim?.release()
  }
}

/** From now on the open session writes this backup. The one before stays as it is. */
export function holdDraft(claim: DraftClaim | null): void {
  if (claim !== held) {
    held?.release()
    held = claim
  }
}

/** Writes the backup of the open session. False when there is no room or no lock. */
export function keepDraft(work: Pick<SceneDraft, 'sceneId' | 'document' | 'output'>): boolean {
  if (isNil(held)) {
    return false
  }

  const draft: SceneDraft = { ...work, id: held.id, savedAt: Date.now() }

  return writeLocal(keyOf(held.id), draft)
}

/** Removes the backup of the open session, which goes on. */
export function clearDraft(): void {
  if (held) {
    removeLocalString(keyOf(held.id))
  }
}

/** The session is over. Later calls of it cannot touch a backup any more. */
export function releaseDraft(): void {
  held?.release()
  held = null
}

/** A deleted card cannot be opened again. A window that still shows it keeps its backup. */
export async function removeCardDrafts(sceneId: string): Promise<void> {
  const drafts = readDrafts().filter((draft) => {
    return draft.sceneId === sceneId
  })

  for (const { id } of drafts) {
    // Without an answer it stays. It only takes up room.
    const claim = await claimOrOwn(id).catch(() => {
      return null
    })

    if (claim) {
      removeLocalString(keyOf(id))
      dropClaim(claim)
    }
  }
}
