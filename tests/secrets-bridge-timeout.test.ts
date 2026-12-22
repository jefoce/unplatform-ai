import { PassThrough } from 'node:stream'

import { isNil } from 'lodash-es'
import { describe, expect, it, vi } from 'vitest'

import {
  __resetSecretsForTests,
  __setSecretsBackendForTests,
  secretsReady,
  secretStatus,
} from '@/server/secrets'
import { BRIDGE_PREFIX, bridgeBackend } from '@/server/secrets/bridge'

interface SentLine {
  id: number
  op: string
}

function setup(timeoutMs: number) {
  const input = new PassThrough()
  const sent: string[] = []

  const backend = bridgeBackend({
    input,
    output: {
      write: (chunk) => {
        sent.push(chunk)

        return true
      },
    },
    timeoutMs,
  })

  return { input, sent, backend }
}

function lastRequest(sent: string[]): SentLine {
  const line = sent.at(-1)
  const prefix = BRIDGE_PREFIX

  if (isNil(line)) {
    throw new Error('no request written')
  }

  if (line.startsWith(prefix) !== true) {
    throw new Error('no request prefix')
  }

  return JSON.parse(line.slice(prefix.length)) as SentLine
}

function writeReply(input: PassThrough, payload: { id: number; ok: boolean; value: string }) {
  input.write(`${JSON.stringify(payload)}\n`)
}

describe('secrets bridge read timeout', () => {
  it('loads keys when the bridge reply is delayed past 60 seconds', async () => {
    vi.useFakeTimers()

    try {
      const { input, sent, backend } = setup(60_000)

      __resetSecretsForTests()
      __setSecretsBackendForTests(backend)
      const loading = secretsReady()

      writeReply(input, {
        id: lastRequest(sent).id,
        ok: true,
        value: JSON.stringify({ state: 'has-access', names: [] }),
      })

      await vi.advanceTimersByTimeAsync(1)
      const line = lastRequest(sent)

      expect(line.op).toBe('getAll')
      await vi.advanceTimersByTimeAsync(61_000)

      writeReply(input, {
        id: line.id,
        ok: true,
        value: JSON.stringify({ OPENROUTER_API_KEY: 'abc12345' }),
      })

      await loading
      expect(secretStatus().keys.OPENROUTER_API_KEY.set).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })
})
