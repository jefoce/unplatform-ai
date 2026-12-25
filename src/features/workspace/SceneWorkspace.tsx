'use client'

import { useRef } from 'react'
import { isEmpty } from 'lodash-es'

import { FeedScrollContext, useFeedScrolled } from '@/features/history/list/feed-scroll'
import { FeedRetry } from '@/features/history/list/FeedRetry'
import { FeedSkeleton } from '@/features/history/list/FeedSkeleton'
import { SceneGallery } from '@/features/scene/SceneGallery'
import { refreshScenes, useScenes } from '@/features/scene/use-scenes'

import { filterScenes, useSceneViewStore } from './scene-view-store'
import { SceneFeed } from './SceneFeed'
import { SceneIsland } from './SceneIsland'

function handleRetry(): void {
  void refreshScenes()
}

/** 3D tab: island, feed and bar in the layout of the Image tab. */
export function SceneWorkspace() {
  const scrollRef = useRef<HTMLDivElement>(null)
  const isScrolled = useFeedScrolled(scrollRef, true)
  const { scenes, isLoading, error } = useScenes()

  const view = useSceneViewStore((state) => {
    return state.view
  })

  const zoom = useSceneViewStore((state) => {
    return state.zoom
  })

  const filters = useSceneViewStore((state) => {
    return state.filters
  })

  const visible = filterScenes(scenes, filters)
  const hasScenes = !isEmpty(scenes)
  const isFailed = Boolean(error) && !hasScenes

  return (
    <SceneGallery
      scrollRef={scrollRef}
      isEmpty={!hasScenes && !isLoading && !isFailed}
      header={
        <FeedScrollContext.Provider value={isScrolled}>
          <SceneIsland />
        </FeedScrollContext.Provider>
      }
    >
      {isLoading && !hasScenes && <FeedSkeleton view={view} zoom={zoom} kind="video" />}
      {isFailed && <FeedRetry error={error} onRetry={handleRetry} />}
      <SceneFeed scenes={visible} />
      {hasScenes && isEmpty(visible) && (
        <p className="py-24 text-center text-sm text-fg-2">No scene matches the filter.</p>
      )}
    </SceneGallery>
  )
}
