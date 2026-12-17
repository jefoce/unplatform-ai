import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.restoreAllMocks()
  vi.resetModules()
})

async function install(): Promise<void> {
  vi.resetModules()

  const { installLogTimestamps } = await import('@/server/log-timestamps')

  installLogTimestamps()
}

describe('installLogTimestamps', () => {
  it('prefixes a console line with one timestamp', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})

    await install()

    console.log('hello', 'world')

    expect(log).toHaveBeenCalledTimes(1)

    const [prefix, ...rest] = log.mock.calls[0] ?? []

    expect(prefix).toMatch(/^\[\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z\]$/)
    expect(rest).toEqual(['hello', 'world'])
  })

  it('leaves a line that already has a timestamp alone', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})

    await install()

    console.log('[2026-11-26T20:00:00.000Z] forwarded')

    expect(log.mock.calls[0]).toEqual(['[2026-11-26T20:00:00.000Z] forwarded'])
  })
})
