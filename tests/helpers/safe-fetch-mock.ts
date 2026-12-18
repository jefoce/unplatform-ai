import { EventEmitter } from 'node:events'
import type { IncomingMessage } from 'node:http'
import type { RequestOptions } from 'node:https'
import { Readable } from 'node:stream'

export interface RequestCall {
  url: URL
  options: RequestOptions
}

export interface MockRequest extends EventEmitter {
  end: () => void
  destroy: () => void
}

export interface MockTransport {
  calls: RequestCall[]
  onRequest?: (call: RequestCall) => void
  queue: (response: IncomingMessage) => void
  reset: () => void
  mockRequest: (
    url: URL,
    options: RequestOptions,
    callback: (res: IncomingMessage) => void,
  ) => MockRequest
}

interface IncomingParams {
  status?: number
  headers?: Record<string, string>
  body?: string
}

export function incoming(params: IncomingParams = {}): IncomingMessage {
  const { status = 200, headers = {}, body = 'video' } = params
  const stream = Readable.from(body === '' ? [] : [Buffer.from(body)])

  const response = Object.assign(stream, {
    statusCode: status,
    statusMessage: status === 200 ? 'OK' : 'Found',
    headers,
    rawHeaders: [],
  })

  return response as unknown as IncomingMessage
}

export function redirect(to: string): IncomingMessage {
  return incoming({ status: 302, headers: { location: to }, body: '' })
}

export function ok(body = 'video'): IncomingMessage {
  return incoming({ body })
}

function makeRequest(onEnd: () => void): MockRequest {
  const emitter = new EventEmitter() as MockRequest

  emitter.end = () => {
    queueMicrotask(() => {
      try {
        onEnd()
      } catch (error) {
        emitter.emit('error', error)
      }
    })
  }

  emitter.destroy = () => {}

  return emitter
}

export function createMockTransport(): MockTransport {
  const calls: RequestCall[] = []
  let nextResponses: IncomingMessage[] = []

  const transport: MockTransport = {
    calls,
    queue: (response) => {
      nextResponses.push(response)
    },
    reset: () => {
      calls.length = 0
      nextResponses = []
      transport.onRequest = undefined
    },
    mockRequest: (url, options, callback) => {
      const call = { url, options }

      calls.push(call)

      return makeRequest(() => {
        transport.onRequest?.(call)
        callback(nextResponses.shift() ?? ok())
      })
    },
  }

  return transport
}

export function invokePin(
  options: RequestOptions,
  request: { all?: boolean; family?: number },
): unknown {
  const lookupFn = options.lookup as unknown as
    | ((
        host: string,
        lookupOptions: { all?: boolean; family?: number },
        callback: (error: NodeJS.ErrnoException | null, address: unknown) => void,
      ) => void)
    | undefined

  if (lookupFn === undefined) {
    throw new Error('Expected a pinned lookup')
  }

  let value: unknown
  let error: NodeJS.ErrnoException | null = null

  lookupFn('openrouter.ai', request, (lookupError, address) => {
    error = lookupError
    value = address
  })

  if (error !== null) {
    throw error
  }

  return value
}
