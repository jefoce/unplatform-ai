import 'server-only'

import type { IncomingMessage, ServerResponse } from 'node:http'

export const API = '/upai/api/v1'

interface RouteErrorParams {
  status: number
  code: string
  message: string
}

export class RouteError extends Error {
  readonly status: number
  readonly code: string

  constructor(params: RouteErrorParams) {
    super(params.message)
    this.status = params.status
    this.code = params.code
  }
}

export async function readBody(request: IncomingMessage, maxBytes: number): Promise<Buffer> {
  const chunks: Buffer[] = []
  let size = 0

  for await (const chunk of request) {
    const bytes = chunk as Buffer

    size += bytes.length

    if (size > maxBytes) {
      throw new RouteError({ status: 413, code: 'too_large', message: 'The request is too large' })
    }

    chunks.push(bytes)
  }

  return Buffer.concat(chunks)
}

export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

export function invalid(message: string): RouteError {
  return new RouteError({ status: 400, code: 'invalid_request', message })
}

interface SendJsonParams {
  response: ServerResponse
  status: number
  data: unknown
}

export function sendJson(params: SendJsonParams): void {
  const { response, status, data } = params

  response.writeHead(status, { 'content-type': 'application/json', 'x-upai-protocol': '1' })
  response.end(JSON.stringify(data))
}

export function sendError(response: ServerResponse, error: RouteError): void {
  if (response.headersSent) {
    response.destroy()

    return
  }

  sendJson({
    response,
    status: error.status,
    data: {
      error: { code: error.code, message: error.message, details: {} },
    },
  })
}
