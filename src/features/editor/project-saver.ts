import { isEmpty } from 'lodash-es'

import type { EditorProject } from '@/core/editor/types'
import { saveEditorProject } from '@/lib/api/editor'
import { toastError } from '@/lib/notify'

const SAVE_DELAY_MS = 500

/** A failed save is tried again on its own, so a short hiccup needs no click. */
const RETRY_MS = 5000

type TimerId = ReturnType<typeof setTimeout>

/**
 * Saves half a second after the last change. Saves run one after another, so an undo during
 * a save can't lose against the older version. A version leaves the list only once it is on disk.
 */
class ProjectSaver {
  private openId: string | null = null

  /** Last version on disk or on its way there. Null when that is not known. */
  private latest: EditorProject | null = null

  /** Newest unsaved version of every project, by id. */
  private readonly waiting = new Map<string, EditorProject>()
  private timer: TimerId | undefined
  private queue: Promise<boolean> = Promise.resolve(true)

  /** A save of these may still be running. When it fails, it is not tried again. */
  private readonly discarded = new WeakSet<EditorProject>()

  /** Versions the person is being asked about. */
  private readonly held = new Set<EditorProject>()

  /** One message is enough for a disk that stays full. */
  private hasWarned = false

  /** Follows the open project. Its first version came from the disk or is new and untouched. */
  follow(project: EditorProject): void {
    if (this.openId !== project.id) {
      void this.flush()
      this.openId = project.id
      this.latest = project

      return
    }

    this.waiting.delete(project.id)

    if (this.latest !== project) {
      this.waiting.set(project.id, project)
    }

    this.wake(SAVE_DELAY_MS)
  }

  /**
   * Writes what is still waiting, also a change that comes in meanwhile.
   * True when everything is on disk.
   */
  async flush(): Promise<boolean> {
    let isWritten = true

    do {
      clearTimeout(this.timer)

      this.queue = this.queue.then(() => {
        return this.saveWaiting()
      })

      isWritten = await this.queue
    } while (isWritten && !isEmpty(this.waiting))

    return isEmpty(this.waiting)
  }

  /**
   * Keeps one version off the disk while the person decides about it, so "discard" stays true.
   * A save that has started already is waited for. False when that one, or a newer version, made
   * the question needless.
   */
  async hold(project: EditorProject): Promise<boolean> {
    this.held.add(project)
    await this.queue

    return this.waiting.get(project.id) === project
  }

  /** The person has decided. What is still waiting is tried again. */
  release(project: EditorProject): void {
    this.held.delete(project)
    this.wake(SAVE_DELAY_MS)
  }

  /** Gives up one version for good. A newer one, or another project, is still saved. */
  discard(project: EditorProject): void {
    this.discarded.add(project)

    if (this.waiting.get(project.id) === project) {
      this.waiting.delete(project.id)
      this.hasWarned = false
    }
  }

  private wake(delayMs: number): void {
    clearTimeout(this.timer)

    if (!isEmpty(this.waiting)) {
      this.timer = setTimeout(() => {
        void this.flush()
      }, delayMs)
    }
  }

  /** False when one of them could not be written, or must not be written now. */
  private async saveWaiting(): Promise<boolean> {
    let isWritten = true

    for (const project of [...this.waiting.values()]) {
      const isSaved = !this.held.has(project) && (await this.save(project))

      isWritten = isWritten && isSaved
    }

    return isWritten
  }

  private async save(project: EditorProject): Promise<boolean> {
    const { id } = project
    const isOpen = this.openId === id

    if (isOpen) {
      this.latest = project
    }

    try {
      await saveEditorProject(project)
      this.hasWarned = false

      // A newer version may have come in while this one was written.
      if (this.waiting.get(id) === project) {
        this.waiting.delete(id)
      }

      return true
    } catch (error) {
      if (!this.discarded.has(project)) {
        this.keepTrying(project, error)
      }

      return false
    }
  }

  private keepTrying(project: EditorProject, error: unknown): void {
    // Nobody knows what is on disk now, so even going back to this version has to save it.
    if (this.latest === project) {
      this.latest = null
    }

    // The person may have gone back to this version, which seemed saved at that time.
    if (!this.waiting.has(project.id)) {
      this.waiting.set(project.id, project)
    }

    if (!this.hasWarned) {
      this.hasWarned = true
      toastError(error, 'Could not save the project')
    }

    this.wake(RETRY_MS)
  }
}

const saver = new ProjectSaver()

export function followProject(project: EditorProject): void {
  saver.follow(project)
}

/** False when a change could not be written. It stays in memory and is tried again. */
export function saveNow(): Promise<boolean> {
  return saver.flush()
}

/** False when the version is on disk after all, or a newer one has taken its place. */
export function holdUnsaved(project: EditorProject): Promise<boolean> {
  return saver.hold(project)
}

export function releaseUnsaved(project: EditorProject): void {
  saver.release(project)
}

export function discardUnsaved(project: EditorProject): void {
  saver.discard(project)
}
