// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { flyAhead } from '../src/core/scene/object-edits'
import { setMode } from '../src/features/scene/scene-actions'
import { draftsOf } from '../src/features/scene/scene-drafts'
import { endSession, startSession, switchSession } from '../src/features/scene/scene-session'
import { editScene, useSceneStore } from '../src/features/scene/scene-store'
import { STORAGE_KEYS } from '../src/lib/storage-keys'
import { documentOf } from './helpers/scene'
import { brighten, openCard, sceneCard } from './helpers/scene-card'

const mocks = vi.hoisted(() => {
  return { confirm: vi.fn(), toast: { info: vi.fn(), warning: vi.fn(), error: vi.fn() } }
})

vi.mock('sonner', () => {
  return { toast: mocks.toast }
})

vi.mock('../src/ui/confirm', () => {
  return { confirmAction: mocks.confirm }
})

const A = crypto.randomUUID()
const B = crypto.randomUUID()

async function begin(mode: 'clip' | 'still'): Promise<void> {
  await startSession({ purpose: 'library', source: { kind: 'new', mode } })
}

beforeEach(() => {
  vi.clearAllMocks()
  window.localStorage.clear()
})

describe('unsaved work', () => {
  it('comes back for its own scene after another one was opened and closed', async () => {
    await openCard(A)
    brighten()

    // The app crashed here. Another card is opened, changed and closed.
    await openCard(B)
    brighten()
    endSession()

    await openCard(A)
    expect(useSceneStore.getState().document.light).toBe('soft')
  })

  it('comes back when the card is picked inside the editor, also after an old run', async () => {
    await openCard(B)
    brighten()

    // The app crashed here. The next window shows an old run of A, then B is picked.
    await startSession({
      purpose: 'library',
      source: { kind: 'record', scene: sceneCard(A), at: 0.7 },
    })

    await switchSession({ purpose: 'library', source: { kind: 'record', scene: sceneCard(B) } })

    expect(useSceneStore.getState().sceneId).toBe(B)
    expect(useSceneStore.getState().document.light).toBe('soft')
    expect(mocks.toast.info).toHaveBeenCalledOnce()

    // Another change goes on top of it.
    editScene('look', (document) => {
      return { ...document, look: 'skin' }
    })

    expect(draftsOf(B, 'clip')[0]?.document).toMatchObject({ light: 'soft', look: 'skin' })
  })

  it('stays when the user goes on to another card and does not discard it', async () => {
    mocks.confirm.mockResolvedValue(false)
    await openCard(A)
    brighten()
    await switchSession({ purpose: 'library', source: { kind: 'record', scene: sceneCard(B) } })

    expect(useSceneStore.getState().sceneId).toBe(A)
    expect(draftsOf(A, 'clip')).toHaveLength(1)
  })

  it('goes only when it was shown and discarded', async () => {
    mocks.confirm.mockResolvedValue(true)
    await openCard(B)
    brighten()
    await openCard(A)
    await switchSession({ purpose: 'library', source: { kind: 'record', scene: sceneCard(B) } })
    await switchSession({ purpose: 'library', source: { kind: 'record', scene: sceneCard(A) } })

    expect(mocks.confirm).toHaveBeenCalledOnce()
    expect(draftsOf(B, 'clip')).toEqual([])
  })
})

describe('room for backups', () => {
  it('keeps a new clip and a new shot apart', async () => {
    await begin('clip')
    brighten()
    await begin('still')
    brighten()
    endSession()
    expect(draftsOf(null, 'still')).toEqual([])

    await begin('clip')
    expect(useSceneStore.getState().document.light).toBe('soft')
  })

  it('never drops another backup to make room for this one', async () => {
    await openCard(A)
    brighten()

    const stored = window.localStorage.length
    const write = Storage.prototype.setItem

    // One backup fits, two do not.
    const small = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function set(
      this: Storage,
      key: string,
      value: string,
    ) {
      if (this.length >= stored && this.getItem(key) === null) {
        throw new Error('QuotaExceededError')
      }

      write.call(this, key, value)
    })

    await openCard(B)
    brighten()
    small.mockRestore()

    expect(draftsOf(A, 'clip')[0]?.document.light).toBe('soft')
    expect(mocks.toast.warning).toHaveBeenCalledOnce()
  })

  it('says so when the browser has no room for the backup', async () => {
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })

    await openCard(A)
    brighten()
    full.mockRestore()

    expect(mocks.toast.warning).toHaveBeenCalledOnce()
  })

  it('passes over a backup it cannot read', async () => {
    const id = crypto.randomUUID()

    window.localStorage.setItem(`${STORAGE_KEYS.sceneDraft}:${id}`, JSON.stringify({ sceneId: A }))
    await openCard(A)
    expect(useSceneStore.getState().document.light).toBe('day')
    brighten()
    expect(draftsOf(A, 'clip')).toHaveLength(1)
  })
})

describe('unsaved work at the top of a scene', () => {
  it('comes back when something was dropped right below the top of the scene', async () => {
    await openCard(A)

    const object = documentOf('studio').objects.at(-1)
    const [key] = object?.keys ?? []

    if (!object || !key) {
      throw new Error('Nothing to drop')
    }

    const high = {
      ...object,
      keys: [{ ...key, position: [0, 499, 0] as [number, number, number] }],
    }

    editScene('drop', (document) => {
      return {
        ...document,
        objects: [flyAhead({ object: high, way: 'drop', clipSeconds: 5 }) ?? high],
      }
    })

    const { document } = useSceneStore.getState()

    // The app crashed here.
    await openCard(B)
    await openCard(A)
    expect(useSceneStore.getState().document).toEqual(document)
    expect(document.objects[0]?.keys).toHaveLength(2)
  })

  it('comes back after a high throw became one shot', async () => {
    await openCard(A)

    const object = documentOf('studio').objects.at(-1)
    const [key] = object?.keys ?? []

    if (!object || !key) {
      throw new Error('Nothing to throw')
    }

    const high = {
      ...object,
      keys: [{ ...key, position: [0, 499, 0] as [number, number, number] }],
    }

    editScene('throw', (document) => {
      return {
        ...document,
        objects: [flyAhead({ object: high, way: 'throw', clipSeconds: 5 }) ?? high],
      }
    })

    useSceneStore.setState({ at: 0.6 / 5 })
    setMode('still')

    const { document } = useSceneStore.getState()

    expect(document.objects[0]?.keys[0]?.position[1]).toBe(500)

    // The app crashed here.
    await openCard(B)
    await openCard(A)
    expect(useSceneStore.getState().document).toEqual(document)
  })
})
