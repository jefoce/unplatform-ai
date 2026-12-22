// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { z } from 'zod'

import { createDraftStore } from '@/lib/create-draft-store'

const DRAFT_KEY = 'test:draft'

const DraftSchema = z.object({
  count: z.number(),
  revision: z.number(),
})

type Draft = z.infer<typeof DraftSchema>

async function waitForRehydrate(): Promise<void> {
  await new Promise((resolve) => {
    setTimeout(resolve, 0)
  })
}

async function createStoreWithStoredDraft(params: {
  stored: Draft
  storedVersion: number
  migrate: (value: unknown) => unknown
}) {
  const { stored, storedVersion, migrate } = params

  window.localStorage.setItem(DRAFT_KEY, JSON.stringify({ state: stored, version: storedVersion }))

  const store = createDraftStore<Draft, Draft>({
    name: DRAFT_KEY,
    version: 2,
    schema: DraftSchema,
    create: () => {
      return { count: 0, revision: 0 }
    },
    partialize: (state) => {
      return { count: state.count, revision: state.revision }
    },
    migrate,
  })

  await waitForRehydrate()

  return store
}

beforeEach(() => {
  window.localStorage.clear()
})

describe('createDraftStore migration', () => {
  it('applies a non-idempotent migration once on a version mismatch', async () => {
    let migrateCalls = 0

    const store = await createStoreWithStoredDraft({
      stored: { count: 4, revision: 1 },
      storedVersion: 1,
      migrate: (value) => {
        migrateCalls += 1

        const parsed = DraftSchema.parse(value)

        return { ...parsed, revision: parsed.revision + 1 }
      },
    })

    expect(migrateCalls).toBe(1)
    expect(store.getState()).toMatchObject({ count: 4, revision: 2 })
  })

  it('applies a non-idempotent migration once to a current-version draft', async () => {
    let migrateCalls = 0

    const store = await createStoreWithStoredDraft({
      stored: { count: 4, revision: 1 },
      storedVersion: 2,
      migrate: (value) => {
        migrateCalls += 1

        const parsed = DraftSchema.parse(value)

        return { ...parsed, revision: parsed.revision + 1 }
      },
    })

    expect(migrateCalls).toBe(1)
    expect(store.getState()).toMatchObject({ count: 4, revision: 2 })
  })
})
