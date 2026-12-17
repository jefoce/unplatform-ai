import { isNil } from 'lodash-es'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { ToolRecord } from '@/core/schemas/tool-record'
import { findToolVersion, readRunStack } from '@/features/tools/tool-run-version'
import { getEditStack } from '@/lib/api/edits'
import { ApiError } from '@/lib/fetcher'

vi.mock('@/lib/api/edits', () => {
  return { getEditStack: vi.fn() }
})

function failedRecord(): ToolRecord {
  return {
    id: 'tool-1',
    role: 'upscale',
    status: 'failed',
    source: { recordKind: 'image', recordId: 'record-1' },
  } as unknown as ToolRecord
}

beforeEach(() => {
  vi.mocked(getEditStack).mockReset()
})

describe('tool run versions', () => {
  it('reads a missing edit stack as no stack instead of an error', async () => {
    vi.mocked(getEditStack).mockRejectedValue(new ApiError({ status: 404, message: 'Not found' }))

    await expect(readRunStack('record-1')).resolves.toBeNull()
  })

  it('reads the stack for a miss that is not a 404', async () => {
    vi.mocked(getEditStack).mockRejectedValue(new ApiError({ status: 500, message: 'Boom' }))

    await expect(readRunStack('record-1')).rejects.toThrow('Boom')
  })

  it('does not read the stack for a run that did not complete', async () => {
    const versionId = await findToolVersion(failedRecord())

    expect(isNil(versionId)).toBe(true)
    expect(getEditStack).not.toHaveBeenCalled()
  })
})
