import { describe, expect, it } from 'vitest'

import { grayCheckSrc } from '@/features/tools/restore-panel'

describe('restore gray check source', () => {
  it('reads the poster thumb for a video, never the clip', () => {
    // WebKit decodes an MP4 handed to an <img>, which froze the desktop viewer.
    const src = grayCheckSrc({
      recordKind: 'video',
      mediaSrc: '/api/media/videos/clip.mp4',
      thumbSrc: '/api/thumbs/videos/clip.preview.webp?w=640',
    })

    expect(src).toBe('/api/thumbs/videos/clip.preview.webp?w=640')
  })

  it('reads the image itself for an image', () => {
    const src = grayCheckSrc({
      recordKind: 'image',
      mediaSrc: '/api/media/images/a.png',
      thumbSrc: '/api/thumbs/images/a.png?w=320',
    })

    expect(src).toBe('/api/media/images/a.png')
  })
})
