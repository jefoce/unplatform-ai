'use client'

import { useMemo, useRef } from 'react'
import { keyBy } from 'lodash-es'

import type { SceneItem } from '@/core/api/scenes'
import { useMediaWidth } from '@/lib/use-media-width'

import { tileRects } from './scene-tile-rects'
import { useSceneViewStore } from './scene-view-store'
import { SceneFeedTile } from './SceneFeedTile'

interface SceneFeedProps {
  scenes: readonly SceneItem[]
}

/** Edge-to-edge tiles, laid out like the Image feed. */
export function SceneFeed(props: SceneFeedProps) {
  const { scenes } = props
  const containerRef = useRef<HTMLDivElement>(null)
  const width = useMediaWidth(containerRef)

  const view = useSceneViewStore((state) => {
    return state.view
  })

  const zoom = useSceneViewStore((state) => {
    return state.zoom
  })

  const rects = useMemo(() => {
    return tileRects({ scenes, view, zoom, width })
  }, [scenes, view, zoom, width])

  const byId = useMemo(() => {
    return keyBy(scenes, 'id')
  }, [scenes])

  const height = Math.max(
    0,
    ...rects.map((rect) => {
      return rect.top + rect.height
    }),
  )

  return (
    <div ref={containerRef} data-feed-view={view} className="relative w-full" style={{ height }}>
      {rects.map((rect) => {
        const { id, ...style } = rect
        const scene = byId[id]

        return (
          scene && (
            <div key={id} className="absolute" style={style}>
              <SceneFeedTile scene={scene} height={rect.height} />
            </div>
          )
        )
      })}
    </div>
  )
}
