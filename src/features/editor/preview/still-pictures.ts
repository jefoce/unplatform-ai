import { isNil } from 'lodash-es'

import type { EditorClip, EditorProject } from '@/core/editor/types'
import { mediaUrl } from '@/lib/api/media-urls'

import { titleShot } from '../title/title-frames'
import type { PictureFrame } from './picture-draw'
import { drawTitle } from './title-picture'

interface StillMoment {
  project: EditorProject
  frame: number
}

/** Loaded images and drawn titles. Asks for a new frame when an image arrives. */
export class StillPictures {
  private readonly images = new Map<string, HTMLImageElement>()
  private readonly titles = new Map<string, PictureFrame>()
  private readonly onLoad: () => void

  constructor(onLoad: () => void) {
    this.onLoad = onLoad
  }

  frameOf(clip: EditorClip, at: StillMoment): PictureFrame | null {
    if (clip.kind === 'title') {
      return this.titleFrame(clip, at)
    }

    return this.imageFrame(clip.sourceRef)
  }

  private imageFrame(ref: string): PictureFrame | null {
    const known = this.images.get(ref)

    if (isNil(known)) {
      const image = new Image()

      image.addEventListener('load', this.onLoad, { once: true })
      image.src = mediaUrl(ref)
      this.images.set(ref, image)

      return null
    }

    if (!known.complete || known.naturalWidth === 0) {
      return null
    }

    return {
      image: known,
      size: { width: known.naturalWidth, height: known.naturalHeight },
      version: ref,
    }
  }

  /** Redrawn only when the title looks different, which is every frame while it moves. */
  private titleFrame(clip: EditorClip, at: StillMoment): PictureFrame {
    const { key, picture } = titleShot(at.project, clip)(at.frame)
    const known = this.titles.get(clip.id)

    if (known?.version === key) {
      return known
    }

    const image = drawTitle(picture)
    const size = { width: image.width, height: image.height }
    const frame = { image, size, version: key }

    this.titles.set(clip.id, frame)

    return frame
  }
}
