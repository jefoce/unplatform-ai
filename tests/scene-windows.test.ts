// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { SceneSource } from '../src/features/shared/scene-builder-store'
import { FakeLocks } from './helpers/fake-locks'
import { sceneCard } from './helpers/scene-card'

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
const NEW_CLIP: SceneSource = { kind: 'new', mode: 'clip' }

let locks = new FakeLocks()

function card(id: string): SceneSource {
  return { kind: 'record', scene: sceneCard(id) }
}

/** Its own copy of the editor. Only the stored backups and the locks are shared. */
async function openWindow(source: SceneSource) {
  vi.resetModules()

  const session = await import('../src/features/scene/scene-session')
  const store = await import('../src/features/scene/scene-store')
  const drafts = await import('../src/features/scene/scene-drafts')
  const { leaveScene } = await import('../src/features/scene/leave-scene')

  await session.startSession({ purpose: 'library', source })

  return {
    ...{ session, drafts, leaveScene },
    light: () => {
      return store.useSceneStore.getState().document.light
    },
    paint: (light: 'soft' | 'night') => {
      store.editScene('light', (document) => {
        return { ...document, light }
      })
    },
  }
}

function keys(): string[] {
  return Object.keys(window.localStorage)
}

/** Lights of the stored backups, to see whose they are. */
function backups(): string[] {
  return keys()
    .map((key) => {
      const text = window.localStorage.getItem(key) ?? '{}'

      return (JSON.parse(text) as { document: { light: string } }).document.light
    })
    .toSorted((a, b) => {
      return a.localeCompare(b)
    })
}

/** Changes a card in a window that then crashes. */
async function leaveWork(): Promise<void> {
  const lost = await openWindow(card(A))

  lost.paint('soft')
  locks.crash(keys()[0]?.split(':').at(-1) ?? '')
}

beforeEach(() => {
  vi.clearAllMocks()
  window.localStorage.clear()
  locks = new FakeLocks()
  vi.stubGlobal('navigator', { ...navigator, locks })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe.each([
  { what: 'a new clip', source: NEW_CLIP },
  { what: 'the same card', source: card(A) },
])('two windows with $what', ({ source }) => {
  it('start apart and keep a backup each', async () => {
    const one = await openWindow(source)

    one.paint('soft')

    const two = await openWindow(source)

    expect(two.light()).toBe('day')
    expect(mocks.toast.info).not.toHaveBeenCalled()
    two.paint('night')
    expect(backups()).toEqual(['night', 'soft'])
    expect(one.light()).toBe('soft')
  })

  it('leave the other backup alone, whether the second is discarded or kept', async () => {
    const one = await openWindow(source)

    one.paint('soft')

    const two = await openWindow(source)

    two.paint('night')
    mocks.confirm.mockResolvedValueOnce(false)
    expect(await two.leaveScene()).toBe(false)
    expect(backups()).toEqual(['night', 'soft'])

    mocks.confirm.mockResolvedValueOnce(true)
    expect(await two.leaveScene()).toBe(true)
    expect(backups()).toEqual(['soft'])
  })

  it('leave the other backup alone when the second is saved', async () => {
    const one = await openWindow(source)

    one.paint('soft')

    const two = await openWindow(source)

    two.paint('night')
    two.session.markSaved(sceneCard(A))
    expect(backups()).toEqual(['soft'])

    // The saved session goes on and gets a backup again.
    two.paint('soft')
    expect(backups()).toEqual(['soft', 'soft'])
  })
})

describe('after a crash', () => {
  it('gives the work to one window only, also when two ask at once', async () => {
    const lost = await openWindow(NEW_CLIP)

    lost.paint('soft')
    locks.crash(keys()[0]?.split(':').at(-1) ?? '')

    const two = await openWindow(card(B))
    const three = await openWindow(card(B))
    const request = { purpose: 'library', source: NEW_CLIP } as const

    await Promise.all([two.session.startSession(request), three.session.startSession(request)])

    expect([two.light(), three.light()].toSorted()).toEqual(['day', 'soft'])
    expect(mocks.toast.info).toHaveBeenCalledOnce()
  })

  it('protects a backup that was taken over from the window that ended before', async () => {
    const one = await openWindow(card(A))

    one.paint('soft')

    // The first window goes away without an answer, and the second takes over.
    one.drafts.releaseDraft()

    await vi.waitFor(() => {
      expect(locks.count).toBe(0)
    })

    const two = await openWindow(card(A))

    expect(two.light()).toBe('soft')
    one.session.endSession()
    one.paint('night')
    expect(backups()).toEqual(['soft'])
  })
})

describe('browsers that can do less', () => {
  it('bring work back without the newest promise helper', async () => {
    vi.stubGlobal('Promise', class extends Promise<unknown> {})
    Object.defineProperty(Promise, 'withResolvers', { value: undefined })
    await leaveWork()

    const two = await openWindow(card(A))

    expect(two.light()).toBe('soft')
    expect(mocks.toast.info).toHaveBeenCalledOnce()

    // The lock is still held: a third window does not get the same work.
    expect((await openWindow(card(A))).light()).toBe('day')
  })

  it('say so when a lock is refused, and lose nothing', async () => {
    await leaveWork()
    locks.isDenied = true

    const two = await openWindow(card(A))

    expect(two.light()).toBe('day')
    expect(mocks.toast.warning).toHaveBeenCalledOnce()

    // The old backup stays. New work has none, and the user is told.
    two.paint('night')
    expect(mocks.toast.warning).toHaveBeenCalledTimes(2)
    await two.drafts.removeCardDrafts(A)
    expect(backups()).toEqual(['soft'])

    locks.isDenied = false
    two.session.endSession()
    expect((await openWindow(card(A))).light()).toBe('soft')
  })

  it.each(['discard', 'save'])(
    'never share a backup when locks come back while both are open: %s',
    async (end) => {
      locks.isDenied = true

      const one = await openWindow(card(A))

      one.paint('soft')
      expect(mocks.toast.warning).toHaveBeenCalledOnce()
      locks.isDenied = false

      const two = await openWindow(card(A))

      expect(two.light()).toBe('day')
      two.paint('night')

      if (end === 'save') {
        one.session.markSaved(sceneCard(A))
      } else {
        mocks.confirm.mockResolvedValueOnce(true)
        await one.leaveScene()
      }

      one.paint('soft')
      expect(backups()).toEqual(['night'])

      // Opening a scene again asks for a lock again.
      await one.session.startSession({ purpose: 'library', source: card(B) })
      one.paint('soft')
      expect(backups()).toEqual(['night', 'soft'])
    },
  )

  it('stay quiet about refused locks when there is nothing to bring back', async () => {
    locks.isDenied = true
    await openWindow(card(A))

    expect(mocks.toast.warning).not.toHaveBeenCalled()
  })

  it('bring work back without any locks', async () => {
    await leaveWork()
    vi.stubGlobal('navigator', { userAgent: '' })

    expect((await openWindow(card(A))).light()).toBe('soft')
  })
})

describe('writes at the same time', () => {
  it('keep both when one falls into the middle of the other', async () => {
    const one = await openWindow(card(A))
    const two = await openWindow(card(B))
    const write = Storage.prototype.setItem
    let isFirst = true

    const slow = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function set(
      this: Storage,
      key: string,
      value: string,
    ) {
      if (isFirst) {
        isFirst = false
        two.paint('night')
      }

      write.call(this, key, value)
    })

    one.paint('soft')
    slow.mockRestore()

    expect(backups()).toEqual(['night', 'soft'])
  })
})

describe('one window', () => {
  it('opens only the last of two quick requests and holds one backup', async () => {
    const { session, light, paint } = await openWindow(card(A))

    paint('soft')

    await Promise.all([
      session.startSession({ purpose: 'library', source: card(B) }),
      session.startSession({ purpose: 'library', source: card(A) }),
    ])

    expect(light()).toBe('soft')
    expect(locks.count).toBe(1)
  })

  it('holds nothing when it is closed before the scene was there', async () => {
    const { session, leaveScene } = await openWindow(card(A))

    await leaveScene()

    const starting = session.startSession({ purpose: 'library', source: card(B) })

    session.cancelStart()
    await starting

    await vi.waitFor(() => {
      expect(locks.count).toBe(0)
    })
  })

  it('removes the backups of a deleted card, but not one that is open elsewhere', async () => {
    const one = await openWindow(card(A))

    one.paint('soft')

    const two = await openWindow(card(B))

    await two.drafts.removeCardDrafts(A)
    expect(backups()).toEqual(['soft'])

    locks.crash(keys()[0]?.split(':').at(-1) ?? '')
    await two.drafts.removeCardDrafts(A)
    expect(backups()).toEqual([])
  })
})
