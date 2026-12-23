import 'server-only'

import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'

import { isNil } from 'lodash-es'

import { SIGN_IN_PATH, SIGN_IN_PORTS } from '@/core/model-sites'

/** Browsers read `localhost` as either one. */
const HOSTS = ['127.0.0.1', '::1'] as const

export interface CallbackServer {
  redirectUri: string
  close: () => void
}

/** Returns the text for the page the browser ends on. */
type HandleCallback = (params: URLSearchParams) => Promise<string>

/** Waits for the one visit the site sends the browser back with. */
export async function startCallbackServer(handle: HandleCallback): Promise<CallbackServer> {
  for (const port of SIGN_IN_PORTS) {
    const servers = await listenOn(port, handle)

    if (!isNil(servers)) {
      return {
        redirectUri: `http://localhost:${port}${SIGN_IN_PATH}`,
        close: () => {
          for (const server of servers) {
            server.close()
          }
        },
      }
    }
  }

  throw new Error('Another program uses the ports for signing in. Close it and try again.')
}

/** Null when the port is taken. A Mac without IPv6 gets by with the first host. */
async function listenOn(port: number, handle: HandleCallback): Promise<Server[] | null> {
  const servers: Server[] = []

  for (const host of HOSTS) {
    const server = createServer((request, response) => {
      void answer({ request, response, port, handle })
    })

    const code = await new Promise<string | null>((resolve) => {
      server.once('error', (error: NodeJS.ErrnoException) => {
        resolve(error.code ?? 'failed')
      })

      server.listen({ port, host, ipv6Only: true }, () => {
        resolve(null)
      })
    })

    if (isNil(code)) {
      server.unref()
      servers.push(server)
    } else if (code === 'EADDRINUSE' || host === HOSTS[0]) {
      for (const open of servers) {
        open.close()
      }

      return null
    }
  }

  return servers
}

interface AnswerParams {
  request: IncomingMessage
  response: ServerResponse
  port: number
  handle: HandleCallback
}

async function answer(params: AnswerParams): Promise<void> {
  const { request, response, port, handle } = params
  const url = new URL(request.url ?? '/', `http://localhost:${port}`)
  const isCallback = request.method === 'GET' && url.pathname === SIGN_IN_PATH

  // A page on another name that points at this computer has no business here.
  if (!isCallback || request.headers.host !== `localhost:${port}`) {
    response.writeHead(404).end()

    return
  }

  const text = await handle(url.searchParams)

  response
    .writeHead(200, {
      'content-type': 'text/html; charset=utf-8',
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'",
      'cache-control': 'no-store',
      'referrer-policy': 'no-referrer',
      connection: 'close',
    })
    .end(pageOf(text))
}

/** `text` is always one of the app's own sentences. */
function pageOf(text: string): string {
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>Unplatform AI</title>
<body style="margin:0;height:100vh;display:grid;place-items:center;background:#111;color:#eee;font:16px system-ui">
<p>${text}</p></body></html>`
}
