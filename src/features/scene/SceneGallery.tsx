import type { ReactNode, RefObject } from 'react'

import { IMAGE_ISLAND_TOP_PX } from '@/core/constants'
import { IMAGE_FEED_TOP_PADDING, SHELL_FRAME } from '@/features/shared/layout'

import { SceneGalleryEmpty } from './SceneGalleryEmpty'
import { SceneNewBar } from './SceneNewBar'

/** `header` floats over the feed, `children` are the tiles. */
interface SceneGalleryProps {
  scrollRef: RefObject<HTMLDivElement | null>
  header: ReactNode
  isEmpty: boolean
  children: ReactNode
}

/** Frame of the 3D tab: tiles behind a floating header, and the bar that makes a scene. */
export function SceneGallery(props: SceneGalleryProps) {
  const { scrollRef, header, isEmpty, children } = props

  return (
    <section
      className="relative flex h-full min-h-0 flex-col overflow-hidden"
      data-landmark="scene-workspace"
    >
      <div className="pointer-events-none absolute inset-x-0 top-0 z-30">
        <div className={SHELL_FRAME} style={{ paddingTop: IMAGE_ISLAND_TOP_PX }}>
          {header}
        </div>
      </div>
      <div
        ref={scrollRef}
        className="absolute inset-0 overflow-y-auto px-1 pb-28"
        style={{ paddingTop: IMAGE_FEED_TOP_PADDING }}
      >
        {isEmpty && <SceneGalleryEmpty />}
        {children}
      </div>
      <SceneNewBar />
    </section>
  )
}
