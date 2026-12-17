// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  getEditStack,
  removeEditStack,
  removeEditVersion,
  setEditCover,
} from '../src/lib/api/edits'

interface Call {
  url: string
  method: string
  body: string | undefined
}

afterEach(() => {
  vi.unstubAllGlobals()
})

function stubFetch(): Call[] {
  const calls: Call[] = []

  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    calls.push({ url, method: init?.method ?? 'GET', body: init?.body as string | undefined })

    return new Response('{}', { status: 200 })
  })

  return calls
}

describe('edit client api', () => {
  it('calls the stack, cover and version routes', async () => {
    const calls = stubFetch()

    await getEditStack('record-1')
    await setEditCover({ recordId: 'record-1', versionId: 'version-2' })
    await removeEditVersion({ recordId: 'record-1', versionId: 'version-2', hasChildren: true })
    await removeEditStack('record-1')

    expect(calls).toEqual([
      { url: '/api/edits/record-1', method: 'GET', body: undefined },
      {
        url: '/api/edits/record-1/cover',
        method: 'PATCH',
        body: JSON.stringify({ coverId: 'version-2' }),
      },
      {
        url: '/api/edits/record-1/versions/version-2?confirm=1',
        method: 'DELETE',
        body: undefined,
      },
      { url: '/api/edits/record-1', method: 'DELETE', body: undefined },
    ])
  })
})
