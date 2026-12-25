import { afterEach, describe, expect, it, vi } from 'vitest'

import type { EngineGrade } from '@/core/grade/grade'

const spawnEngine = vi.hoisted(() => {
  return vi.fn()
})

const probeVideo = vi.hoisted(() => {
  return vi.fn()
})

vi.mock('@/server/tools/onnx/engine-spawn', async (original) => {
  return { ...(await original<object>()), spawnEngine }
})

vi.mock('@/server/tools/video/frames', async (original) => {
  return { ...(await original<object>()), probeVideo }
})

const { runGradeVideo } = await import('@/server/tools/grade/video')
const { openGradeClient } = await import('@/server/tools/grade/client')
const { isHdrLine } = await import('@/server/tools/video/color')
const { assertGradableVideo } = await import('@/server/tools/grade/video-limits')
const { engineGradeOf, NEUTRAL_GRADE } = await import('@/core/grade/grade')

const RUN_ID = '00000000-0000-4000-8000-000000000601'
const SETTINGS: EngineGrade = engineGradeOf(NEUTRAL_GRADE)

function fakeWorker() {
  return {
    onMessage: vi.fn(),
    onError: vi.fn(),
    onExit: vi.fn(),
    isReady: vi.fn(),
    postMessage: vi.fn(),
    terminate: vi.fn(async () => {}),
  }
}

function runWith(signal: AbortSignal) {
  probeVideo.mockResolvedValue({
    durationSec: 1,
    width: 320,
    height: 240,
    fps: 24,
    hasAudio: false,
    audioCodec: null,
    hasAlpha: false,
    isHdr: false,
    color: { matrix: 'bt709', isTagged: true },
  })

  return runGradeVideo({
    id: RUN_ID,
    runId: RUN_ID,
    sourcePath: 'clip.mp4',
    settings: SETTINGS,
    signal,
  })
}

afterEach(() => {
  vi.clearAllMocks()
})

describe('workers of a graded clip', () => {
  it('closes the one that started when the other did not', async () => {
    const started = fakeWorker()

    spawnEngine
      .mockImplementationOnce(async () => {
        return started
      })
      .mockRejectedValueOnce(new Error('No process'))

    await expect(runWith(new AbortController().signal)).rejects.toThrow('No process')
    expect(started.terminate).toHaveBeenCalled()
  })

  it('closes a child that was starting when the run was cancelled', async () => {
    const worker = fakeWorker()
    const controller = new AbortController()

    spawnEngine.mockImplementationOnce(async () => {
      controller.abort()

      return worker
    })

    await expect(openGradeClient(controller.signal)).rejects.toThrow()
    expect(worker.terminate).toHaveBeenCalled()
  })
})

const line = (tags: string) => {
  return `Stream #0:0: Video: hevc (Main 10), yuv420p10le(${tags}), 1280x720, 24 fps`
}

describe('clips Grade would damage', () => {
  it('spots HDR and wide colours by their tags', () => {
    expect(isHdrLine(line('tv, bt2020nc/bt2020/smpte2084'))).toBe(true)
    expect(isHdrLine(line('tv, bt2020nc/bt2020/arib-std-b67'))).toBe(true)
    expect(isHdrLine(line('tv, bt709'))).toBe(false)
    expect(isHdrLine(line('tv, smpte170m'))).toBe(false)
  })

  it('refuses them with a reason', () => {
    expect(() => {
      assertGradableVideo({ isHdr: true, hasAlpha: false })
    }).toThrow('HDR')

    expect(() => {
      assertGradableVideo({ isHdr: false, hasAlpha: true })
    }).toThrow('transparency')

    expect(() => {
      assertGradableVideo({ isHdr: false, hasAlpha: false })
    }).not.toThrow()
  })
})
