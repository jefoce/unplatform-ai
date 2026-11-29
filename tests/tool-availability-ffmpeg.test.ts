import { beforeEach, describe, expect, it, vi } from 'vitest'

import { assertToolAvailable } from '@/server/tools/availability'

const state = vi.hoisted(() => {
  return { isReady: false }
})

vi.mock('@/server/media/ffmpeg-capabilities', () => {
  return {
    ffmpegCapabilities: async () => {
      return {
        isReady: state.isReady,
        missing: state.isReady ? [] : ['demuxer rawvideo'],
        reason: state.isReady ? null : 'Video tools need an updated ffmpeg',
      }
    },
  }
})

describe('assertToolAvailable with ffmpeg', () => {
  beforeEach(() => {
    state.isReady = false
  })

  it('rejects a video tool when the build misses a component', async () => {
    await expect(
      assertToolAvailable({
        kind: 'remove_background',
        recordId: 'record-1',
        versionId: null,
        isVideo: true,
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
      }),
    ).resolves.toBeUndefined()
  })

  it('allows a video tool when the build has every component', async () => {
    state.isReady = true

    await expect(
      assertToolAvailable({
        kind: 'upscale',
        recordId: 'record-3',
        versionId: null,
        isVideo: true,
      }),
    ).resolves.toBeUndefined()
  })
})
