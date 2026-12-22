import 'server-only'

import readline from 'node:readline'

import { isNil, isString } from 'lodash-es'
import { z } from 'zod'

import { messageOf } from '@/core/errors'
import { isNonEmptyString, isRecord } from '@/core/guards'
import { SECRET_NAMES, type SecretName } from '@/core/secret-names'
import { type SecretProbeResult, SecretProbeResultSchema } from '@/core/secrets/keychain-access'

import { globalState } from '../global-state'
import type { SecretBackend } from './types'

export const BRIDGE_PREFIX = '@@upai-secrets '
const DEFAULT_TIMEOUT_MS = 60_000

interface BridgeOutput {
  write(chunk: string): unknown
}

export interface BridgeOptions {
  input?: NodeJS.ReadableStream
  output?: BridgeOutput
  timeoutMs?: number
}

const BridgeReplySchema = z.object({
  id: z.number(),
  ok: z.boolean(),
  value: z.string().nullish(),
  error: z.string().optional(),
  code: z.string().optional(),
})

type Reply = z.infer<typeof BridgeReplySchema>

/**
 * Raised when the parent app reports no usable OS keychain.
 */
export class KeychainUnavailableError extends Error {
  readonly code = 'unavailable'

  constructor(message = 'No system keychain found') {
    super(message)
    this.name = 'KeychainUnavailableError'
  }
}

interface Pending {
  resolve(reply: Reply): void
  timer: NodeJS.Timeout | null
}

type Op = 'get' | 'set' | 'remove' | 'getAll' | 'probe'

interface CallParams {
  op: Op
  name: SecretName | ''
  value?: string
}

interface BridgeClient {
  pending: Map<number, Pending>
  next: number
}

const bridgeClients = globalState<WeakMap<NodeJS.ReadableStream, BridgeClient>>(
  'secretsBridgeClients',
  () => {
    return new WeakMap()
  },
)

/**
 * Desktop backend: asks the parent app over stdin/stdout. No keychain code in Node.
 */
export interface ProbedSecretBackend extends SecretBackend {
  probe: () => Promise<SecretProbeResult>
}

function deliverReply(client: BridgeClient, line: string): void {
  const reply = parseReply(line)

  if (!reply) {
    return
  }

  const entry = client.pending.get(reply.id)

  if (!entry) {
    return
  }

  client.pending.delete(reply.id)

  if (!isNil(entry.timer)) {
    clearTimeout(entry.timer)
  }

  entry.resolve(reply)
}

function clientFor(input: NodeJS.ReadableStream): BridgeClient {
  const existing = bridgeClients.get(input)

  if (!isNil(existing)) {
    return existing
  }

  const client: BridgeClient = { pending: new Map(), next: 1 }
  const lines = readline.createInterface({ input })

  bridgeClients.set(input, client)

  lines.on('line', (line) => {
    deliverReply(client, line)
  })

  return client
}

export function bridgeBackend(options: BridgeOptions = {}): ProbedSecretBackend {
  const input = options.input ?? process.stdin
  const output = options.output ?? process.stdout
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const client = clientFor(input)

  const call = (params: CallParams) => {
    const { op, name, value } = params
    const isProbe = op === 'probe'

    return new Promise<Reply>((resolve, reject) => {
      const id = client.next

      client.next += 1

      let timer: NodeJS.Timeout | null = null

      if (isProbe) {
        timer = setTimeout(() => {
          client.pending.delete(id)
          reject(new Error('Keychain did not answer. Check for a macOS keychain prompt.'))
        }, timeoutMs)
      }

      client.pending.set(id, { resolve, timer })
      output.write(`${BRIDGE_PREFIX}${JSON.stringify({ id, op, name, value })}\n`)
    })
  }

  return {
    kind: 'keychain',
    probe: async () => {
      try {
        const reply = unwrap(await call({ op: 'probe', name: '' }))

        return parseProbe(reply.value)
      } catch (error) {
        return { state: 'failed', names: [], error: messageOf(error, 'Keychain probe failed') }
      }
    },
    getAll: async () => {
      return parseAll(unwrap(await call({ op: 'getAll', name: '' })).value)
    },
    get: async (name) => {
      return unwrap(await call({ op: 'get', name })).value ?? null
    },
    set: async (name, value) => {
      unwrap(await call({ op: 'set', name, value }))
    },
    remove: async (name) => {
      unwrap(await call({ op: 'remove', name }))
    },
  }
}

function parseReply(line: string): Reply | null {
  let raw: unknown

  try {
    raw = JSON.parse(line)
  } catch {
    return null
  }

  const parsed = BridgeReplySchema.safeParse(raw)

  if (!parsed.success) {
    return null
  }

  return parsed.data
}

function parseAll(raw: string | null | undefined): Partial<Record<SecretName, string>> {
  if (!isNonEmptyString(raw)) {
    return {}
  }

  let parsed: unknown

  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new Error('Keychain returned a bad value')
  }

  if (!isRecord(parsed)) {
    throw new Error('Keychain returned a bad value')
  }

  const values: Partial<Record<SecretName, string>> = {}

  for (const name of SECRET_NAMES) {
    const value = parsed[name]

    if (isString(value) && value !== '') {
      values[name] = value
    }
  }

  return values
}

function parseProbe(raw: string | null | undefined): SecretProbeResult {
  if (!isNonEmptyString(raw)) {
    return { state: 'failed', names: [], error: 'Keychain probe returned an empty value' }
  }

  let parsed: unknown

  try {
    parsed = JSON.parse(raw)
  } catch {
    return { state: 'failed', names: [], error: 'Keychain probe returned a bad value' }
  }

  const result = SecretProbeResultSchema.safeParse(parsed)

  if (!result.success) {
    return { state: 'failed', names: [], error: 'Keychain probe returned a bad value' }
  }

  return result.data
}

function unwrap(reply: Reply): Reply {
  if (reply.ok) {
    return reply
  }

  if (reply.code === 'unavailable') {
    throw new KeychainUnavailableError(reply.error)
  }

  throw new Error(reply.error ?? 'Keychain request failed')
}
