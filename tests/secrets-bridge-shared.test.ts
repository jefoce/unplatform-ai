import { PassThrough } from 'node:stream'

import { isNil } from 'lodash-es'
import { describe, expect, it } from 'vitest'

import { BRIDGE_PREFIX, bridgeBackend } from '@/server/secrets/bridge'

interface SentLine {
  id: number
  op: string
  name: string
  value?: string
}

describe('secrets bridge shared client', () => {
  it('resolves requests from two backends in any reply order without losing a reply', async () => {
    const input = new PassThrough()
    const sent: string[] = []

    const output = {
      write: (chunk: string) => {
        sent.push(chunk)

        return true
      },
    }

    const first = bridgeBackend({ input, output })
    const second = bridgeBackend({ input, output })

    const key = first.get('OPENROUTER_API_KEY')
    const all = second.getAll()

    const lines = sent.map((chunk) => {
      expect(chunk.startsWith(BRIDGE_PREFIX)).toBe(true)

      return JSON.parse(chunk.slice(BRIDGE_PREFIX.length)) as SentLine
    })

    const [keyLine, allLine] = lines

    if (isNil(keyLine) || isNil(allLine)) {
      throw new Error('missing bridge requests')
    }

    expect(keyLine).toMatchObject({ op: 'get' })
    expect(allLine).toMatchObject({ op: 'getAll' })
    expect(keyLine.id).not.toBe(allLine.id)

    const replies = [
      { id: allLine.id, ok: true, value: JSON.stringify({ R2_BUCKET: 'bucket' }) },
      { id: keyLine.id, ok: true, value: 'abc12345' },
    ]
      .map((payload) => {
        return `${JSON.stringify(payload)}\n`
      })
      .join('')

    input.write(replies.slice(0, 13))
    input.write(replies.slice(13, 45))
    input.write(replies.slice(45))

    await expect(key).resolves.toBe('abc12345')
    await expect(all).resolves.toEqual({ R2_BUCKET: 'bucket' })
  })
})
