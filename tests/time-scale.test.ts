import { afterEach, describe, expect, it, vi } from 'vitest'

async function loadScale(env: Record<string, string>) {
  vi.resetModules()

  for (const [name, value] of Object.entries(env)) {
    vi.stubEnv(name, value)
  }

  return import('../src/core/time-scale')
}

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('timeScale', () => {
  it('returns one outside the inlined e2e build', async () => {
    const { timeScale, scaled } = await loadScale({})

    expect(timeScale()).toBe(1)
    expect(scaled(15_000)).toBe(15_000)
  })

  it('uses the build scale in the inlined e2e build', async () => {
    const { timeScale, scaled } = await loadScale({
      NEXT_PUBLIC_E2E_FAST: '1',
      NEXT_PUBLIC_E2E_BUILD: '1',
      NEXT_PUBLIC_E2E_TIME_SCALE: '6',
    })

    expect(timeScale()).toBe(6)
    expect(scaled(15_000)).toBe(2_500)
  })

  it('forces one when E2E_FAST is 0', async () => {
    const { timeScale } = await loadScale({
      NEXT_PUBLIC_E2E_FAST: '1',
      NEXT_PUBLIC_E2E_BUILD: '1',
      NEXT_PUBLIC_E2E_TIME_SCALE: '6',
      E2E_FAST: '0',
    })

    expect(timeScale()).toBe(1)
  })

  it('returns one for an invalid scale', async () => {
    for (const value of ['', '0', '-3', 'abc']) {
      const { timeScale } = await loadScale({
        NEXT_PUBLIC_E2E_FAST: '1',
        NEXT_PUBLIC_E2E_BUILD: '1',
        NEXT_PUBLIC_E2E_TIME_SCALE: value,
      })

      expect(timeScale()).toBe(1)
    }
  })

  it('clamps a scale above the maximum', async () => {
    const { timeScale } = await loadScale({
      NEXT_PUBLIC_E2E_FAST: '1',
      NEXT_PUBLIC_E2E_BUILD: '1',
      NEXT_PUBLIC_E2E_TIME_SCALE: '100',
    })

    expect(timeScale()).toBe(20)
  })
})
