import { DeleteObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createS3Store } from '@/server/storage/s3-store'

const STORE = createS3Store({
  endpoint: 'https://example.invalid',
  region: 'auto',
  bucket: 'bucket',
  accessKeyId: 'id',
  secretAccessKey: 'secret',
})

const answer = vi.fn()

beforeEach(() => {
  answer.mockReset()
  vi.spyOn(S3Client.prototype, 'send').mockImplementation(answer)
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('storage test', () => {
  it('fails when the keys cannot delete', async () => {
    answer.mockImplementation((command: unknown) => {
      if (command instanceof DeleteObjectCommand) {
        return Promise.reject(Object.assign(new Error('denied'), { name: 'AccessDenied' }))
      }

      return Promise.resolve({})
    })

    await expect(STORE.testConnection()).resolves.toMatchObject({ ok: false })
  })

  it('passes when it can write, find and delete', async () => {
    answer.mockResolvedValue({})

    await expect(STORE.testConnection()).resolves.toEqual({ ok: true })
    expect(answer).toHaveBeenCalledTimes(3)
  })
})
