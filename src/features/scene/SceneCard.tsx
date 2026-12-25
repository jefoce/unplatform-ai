'use client'

import { isNil } from 'lodash-es'
import type { KeyboardEvent, MouseEvent, ReactNode } from 'react'

import type { SceneItem } from '@/core/api/scenes'
import { isOwnEvent } from '@/lib/events'

import { coverRender, openScene } from './scene-card-actions'
import { SceneCardMedia } from './SceneCardMedia'
import { SceneCardTitle } from './SceneCardTitle'

/** `children` are the buttons over the picture. */
interface SceneCardProps {
  scene: SceneItem
  children: ReactNode
}

/** One 3D scene with its latest render. A click opens it for editing. */
export function SceneCard(props: SceneCardProps) {
  const { scene } = props
  const render = coverRender(scene)
  const { mode, seconds, aspect } = scene.document.format
  const isStill = mode === 'still'
  const length = isStill ? 'One shot' : `${String(seconds)} s`

  const handleClick = (event: MouseEvent<HTMLDivElement>) => {
    const isControl = (event.target as HTMLElement).closest('button, input')

    if (isOwnEvent(event) && !isControl) {
      openScene(scene)
    }
  }

  const handleKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const isPress = event.key === 'Enter' || event.key === ' '

    if (isPress && event.target === event.currentTarget) {
      event.preventDefault()
      openScene(scene)
    }
  }

  return (
    <div
      role="button"
      tabIndex={0}
      data-scene-card={scene.id}
      aria-label={`Edit ${scene.title}`}
      onClick={handleClick}
      onKeyDown={handleKey}
      className="group/card @container relative isolate size-full cursor-pointer overflow-hidden bg-surface outline-none"
    >
      {!isNil(render) && <SceneCardMedia render={render} />}
      {props.children}
      <div className="pointer-events-none absolute bottom-2 left-2 z-20 flex max-w-[calc(100%-1rem)] items-center gap-1 rounded-control bg-backdrop pr-2 opacity-0 transition-opacity group-hover/card:pointer-events-auto group-hover/card:opacity-100 group-has-focus-visible/card:pointer-events-auto group-has-focus-visible/card:opacity-100 focus-within:pointer-events-auto focus-within:opacity-100 pointer-coarse:pointer-events-auto pointer-coarse:opacity-100">
        <SceneCardTitle key={scene.title} scene={scene} />
        <span className="hidden shrink-0 text-xs text-fg-2 @3xs:inline">
          {length} · {aspect}
        </span>
      </div>
    </div>
  )
}
