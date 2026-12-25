'use client'

import { type ChangeEvent, type KeyboardEvent, useState } from 'react'

import type { SceneRecord } from '@/core/schemas/scene-record'

import { renameScene } from './scene-card-actions'

const MAX_TITLE = 80

function handleKey(event: KeyboardEvent<HTMLInputElement>): void {
  if (event.key === 'Enter') {
    event.currentTarget.blur()
  }
}

interface SceneCardTitleProps {
  scene: SceneRecord
}

/** The name is a field that looks like text until it is used. */
export function SceneCardTitle(props: SceneCardTitleProps) {
  const { scene } = props
  const [title, setTitle] = useState(scene.title)

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    setTitle(event.target.value)
  }

  const handleSave = () => {
    const next = title.trim()

    if (next === '' || next === scene.title) {
      setTitle(scene.title)

      return
    }

    void renameScene(scene, next)
  }

  return (
    <input
      aria-label="Scene name"
      value={title}
      maxLength={MAX_TITLE}
      onChange={handleChange}
      onBlur={handleSave}
      onKeyDown={handleKey}
      className="field-sizing-content max-w-full min-w-0 truncate rounded-chip bg-transparent px-1.5 py-1 text-xs font-medium text-fg transition outline-none hover:bg-hover focus:bg-hover"
    />
  )
}
