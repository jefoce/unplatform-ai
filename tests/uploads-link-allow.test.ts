import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => {
  return {}
})

vi.mock('@/server/session', () => {
  return {
    hasSession: () => {
      return true
    },
  }
})

const deps = vi.hoisted(() => {
  return {
    createLinkUpload: vi.fn(async () => {
      return { id: 'upload-1' }
    }),
    folderForPath: vi.fn(async (): Promise<{ id: string; relPath: string } | null> => {
      return null
    }),
  }
})

vi.mock('@/server/services/uploads', () => {
  return {
    createGenerationLinkUpload: vi.fn(),
    createLinkUpload: deps.createLinkUpload,
  }
})

vi.mock('@/server/repos/folders', () => {
  return { folderForPath: deps.folderForPath }
})

const route = await import('@/app/api/uploads/link/route')
const { rememberNativePick } = await import('@/server/services/native-picks')

function request(absPath: string): Request {
  return new Request('http://127.0.0.1:3000/api/uploads/link', {
    method: 'POST',
    headers: {
      host: '127.0.0.1:3000',
      'sec-fetch-site': 'same-origin',
      'content-type': 'application/json',
    },
    body: JSON.stringify({ absPath }),
  })
}

beforeEach(() => {
  deps.createLinkUpload.mockClear()
  deps.folderForPath.mockReset()
  deps.folderForPath.mockResolvedValue(null)
})

describe('POST /api/uploads/link absPath', () => {
  it('refuses a path outside every folder and every native pick', async () => {
    const response = await route.POST(request('/etc/hosts'))

    expect(response.status).toBe(403)
    expect(deps.createLinkUpload).not.toHaveBeenCalled()
  })

  it('links a path a native pick remembered once', async () => {
    rememberNativePick('/tmp/picked.png')

    const first = await route.POST(request('/tmp/picked.png'))
    const second = await route.POST(request('/tmp/picked.png'))

    expect(first.status).toBe(201)
    expect(second.status).toBe(403)
  })

  it('links a path inside a connected folder without a native pick', async () => {
    deps.folderForPath.mockResolvedValue({ id: 'folder-1', relPath: 'picked.png' })

    const response = await route.POST(request('/tmp/folder/picked.png'))

    expect(response.status).toBe(201)
  })
})
