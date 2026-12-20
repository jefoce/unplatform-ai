import 'server-only'

import { globalState } from '../global-state'

export const MOCK_BODY_PROVIDERS = ['openrouter', 'custom'] as const
export type MockBodyProvider = (typeof MOCK_BODY_PROVIDERS)[number]

export const MOCK_BODY_KINDS = ['image', 'video'] as const
export type MockBodyKind = (typeof MOCK_BODY_KINDS)[number]

interface MockBodyStore {
  bodies: Partial<Record<string, unknown>>
}

const store = globalState<MockBodyStore>('mockBodies', () => {
  return { bodies: {} }
})

interface RecordMockBodyParams {
  provider: MockBodyProvider
  kind: MockBodyKind
  body: unknown
}

/** Last request body the in-process mock sent to the provider API. E2E only. */
export function recordMockBody(params: RecordMockBodyParams): void {
  const { provider, kind, body } = params

  store.bodies[`${provider}.${kind}`] = body
}

export function mockRequestBody(provider: MockBodyProvider, kind: MockBodyKind): unknown {
  return store.bodies[`${provider}.${kind}`] ?? null
}
