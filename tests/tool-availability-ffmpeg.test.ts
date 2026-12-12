import { beforeEach, describe, expect, it, vi } from 'vitest'

import { assertToolAvailable } from '@/server/tools/availability'

const mock = vi.hoisted(() => {
  const state = { isReady: false }

  const read = async () => {
    return {
      isReady: state.isReady,
      missing: state.isReady ? [] : ['demuxer rawvideo'],
      reason: state.isReady ? null : 'Video tools need an updated ffmpeg',
    }
  }

  return { state, read }
})

vi.mock('@/server/media/ffmpeg-capabilities', () => {
  return {
    ffmpegCapabilities: mock.read,
    readFfmpegCapabilities: mock.read,
  }
})

describe('assertToolAvailable with ffmpeg', () => {
  beforeEach(() => {
    mock.state.isReady = false
  })

  it('rejects a video tool when the build misses a component', async () => {
    await expect(
      assertToolAvailable({
        kind: 'remove_background',
        recordId: 'record-1',
        versionId: null,
        isVideo: true,
        scale: null,
      }),
    ).rejects.toThrow('Video tools need an updated ffmpeg')
  })

  it('allows an image tool without the video components', async () => {
    await expect(
      assertToolAvailable({
        kind: 'remove_background',
        recordId: 'record-2',
        versionId: null,
        isVideo: false,
        scale: null,
      }),
    ).resolves.toBeUndefined()
  })

  it('allows a video tool when the build has every component', async () => {
    mock.state.isReady = true

    await expect(
      assertToolAvailable({
        kind: 'upscale',
        recordId: 'record-3',
        versionId: null,
        isVideo: true,
        scale: null,
      }),
    ).resolves.toBeUndefined()
  })
})
