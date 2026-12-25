import { beforeEach, describe, expect, it, vi } from 'vitest'

import type * as FilmEngineModule from '@/features/editor/preview/film-engine'

const mocks = vi.hoisted(() => {
  return { toastError: vi.fn(), load: vi.fn() }
})

vi.mock('@/lib/notify', () => {
  return { toastError: mocks.toastError }
})

vi.mock('@/features/editor/preview/film-parts', () => {
  return { loadFilmParts: mocks.load }
})

const PARTS = { TILE_SIDE: 512 }

let filmEngine: typeof FilmEngineModule.filmEngine

/** Lets every waiting promise finish. */
async function settle(): Promise<void> {
  for (let turn = 0; turn < 20; turn += 1) {
    await Promise.resolve()
  }
}

beforeEach(async () => {
  vi.useFakeTimers()
  vi.resetModules()
  vi.resetAllMocks()
  filmEngine = (await import('@/features/editor/preview/film-engine')).filmEngine
})

describe('the film engine of the timeline', () => {
  it('redraws once when it is there, however often it was asked for', async () => {
    mocks.load.mockResolvedValue(PARTS)
    const redraw = vi.fn()

    for (let draw = 0; draw < 10; draw += 1) {
      expect(filmEngine(redraw)).toBeNull()
    }

    await settle()

    expect(redraw).toHaveBeenCalledTimes(1)
    expect(mocks.load).toHaveBeenCalledTimes(1)
    expect(filmEngine(redraw)).toEqual(PARTS)
  })

  it('never redraws after a failure, says so once, and tries again later', async () => {
    mocks.load.mockRejectedValue(new Error('gone'))

    const redraw = vi.fn(() => {
      filmEngine(redraw)
    })

    for (let draw = 0; draw < 10; draw += 1) {
      filmEngine(redraw)
      await settle()
    }

    expect(redraw).not.toHaveBeenCalled()
    expect(mocks.load).toHaveBeenCalledTimes(1)
    expect(mocks.toastError).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(60_000)
    mocks.load.mockResolvedValue(PARTS)
    filmEngine(redraw)
    await settle()

    expect(filmEngine(redraw)).toEqual(PARTS)
    expect(redraw).toHaveBeenCalledTimes(1)
  })
})

describe('the files the page loads for it', () => {
  it('have every part it uses', async () => {
    const files = await Promise.all(
      ['lens', 'film', 'grain', 'light'].map(async (name): Promise<object> => {
        return import(`../public/grade/${name}.mjs`)
      }),
    )

    expect(Object.assign({}, ...files)).toMatchObject({
      lensRays: expect.any(Function) as unknown,
      weaveShift: expect.any(Function) as unknown,
      flickerGain: expect.any(Function) as unknown,
      dustSpots: expect.any(Function) as unknown,
      grainTile: expect.any(Function) as unknown,
      grainOffset: expect.any(Function) as unknown,
      edgeSigma: expect.any(Function) as unknown,
      SPOT_COVER: expect.any(Number) as unknown,
      TILE_SIDE: 512,
      HALATION_SIGMA: expect.any(Number) as unknown,
      BLOOM_SIGMA: expect.any(Number) as unknown,
      SOFTEN_SIGMA: expect.any(Number) as unknown,
    })
  })
})
