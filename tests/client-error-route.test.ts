import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/server/session', () => {
  return {
    hasSession: () => {
      return true
    },
  }
})

const { POST } = await import('@/app/api/client-error/route')

function request(body: unknown, host = '127.0.0.1:3000'): Request {
  return new Request('http://127.0.0.1:3000/api/client-error', {
    method: 'POST',
    headers: {
      host,
      'sec-fetch-site': 'same-origin',
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
  })
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('client error route', () => {
  it('logs the message, stack and url as [client-error]', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})

    const response = await POST(
      request({ message: 'boom', stack: 'at App', url: 'http://127.0.0.1:3000/?tab=image' }),
    )

    expect(response.status).toBe(204)

    expect(logged).toHaveBeenCalledWith('[client-error]', {
      message: 'boom',
      stack: 'at App',
      url: 'http://127.0.0.1:3000/?tab=image',
    })
  })

  it('rejects a body without a url', async () => {
    const response = await POST(request({ message: 'boom' }))

    expect(response.status).toBe(400)
  })

  it('rejects a foreign host', async () => {
    const response = await POST(request({ message: 'boom', url: '/?tab=image' }, 'example.com'))

    expect(response.status).toBe(403)
  })
})
