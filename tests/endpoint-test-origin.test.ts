import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => {
  return {}
})

const { isBlockedEndpointUrl } = await import('@/server/services/endpoint-test-http')

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('isBlockedEndpointUrl', () => {
  it('rejects the cloud metadata host', () => {
    expect(isBlockedEndpointUrl('http://169.254.169.254/')).toBe(true)
    expect(isBlockedEndpointUrl('http://metadata.google.internal/')).toBe(true)
  })

  it('rejects a metadata host with a trailing dot', () => {
    expect(isBlockedEndpointUrl('http://metadata.google.internal./')).toBe(true)
    expect(isBlockedEndpointUrl('http://169.254.169.254./')).toBe(true)
  })

  it('rejects a metadata address in IPv4-mapped IPv6 form', () => {
    expect(isBlockedEndpointUrl('http://[::ffff:169.254.169.254]/')).toBe(true)
  })

  it('rejects the sidecar origin and port', () => {
    vi.stubEnv('PORT', '3000')

    expect(isBlockedEndpointUrl('http://127.0.0.1:3000')).toBe(true)
    expect(isBlockedEndpointUrl('http://localhost:3000')).toBe(true)
    expect(isBlockedEndpointUrl('http://127.0.0.1:4100')).toBe(false)
  })

  it('rejects the sidecar origin when PORT is unset', () => {
    vi.stubEnv('PORT', undefined)

    expect(isBlockedEndpointUrl('http://127.0.0.1:3000')).toBe(true)
    expect(isBlockedEndpointUrl('http://127.0.0.1:4100')).toBe(false)
  })

  it('allows a normal provider origin', () => {
    vi.stubEnv('PORT', '3000')

    expect(isBlockedEndpointUrl('https://api.example.com')).toBe(false)
  })

  it('allows a LAN ComfyUI endpoint', () => {
    vi.stubEnv('PORT', '3000')

    expect(isBlockedEndpointUrl('http://192.168.1.20:8188')).toBe(false)
    expect(isBlockedEndpointUrl('http://127.0.0.1:8188')).toBe(false)
  })
})
