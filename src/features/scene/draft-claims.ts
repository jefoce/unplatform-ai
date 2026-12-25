import { STORAGE_KEYS } from '@/lib/storage-keys'

/** The right to change one backup. Only one window at a time has it. */
export interface DraftClaim {
  id: string

  /** Lets another window take it. */
  release: () => void
}

const LOCK_PREFIX = `${STORAGE_KEYS.sceneDraft}:`

/**
 * Takes a backup unless another window works on it. The browser gives a lock back when
 * its window closes or crashes, so unlike a stored flag it never stays behind.
 * Null when another window has it. Throws when the browser gives no lock at all.
 */
export async function claimDraft(id: string): Promise<DraftClaim | null> {
  // Very old webviews have no locks. There the backups work for one window.
  if (typeof navigator === 'undefined' || !('locks' in navigator)) {
    return { id, release: () => {} }
  }

  return new Promise((resolve, reject) => {
    navigator.locks
      .request(`${LOCK_PREFIX}${id}`, { ifAvailable: true }, (lock) => {
        if (!lock) {
          resolve(null)

          return
        }

        // The lock is kept until this promise ends. `Promise.withResolvers` is newer
        // than locks, and some supported Macs have only the locks.
        return new Promise<void>((release) => {
          resolve({ id, release })
        })
      })
      .catch(reject)
  })
}
