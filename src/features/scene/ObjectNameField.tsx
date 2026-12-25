'use client'

import type { ChangeEvent } from 'react'

import { MAX_OBJECT_NAME, type SceneObject } from '@/core/scene/scene-object'
import { Input } from '@/ui/form/Input'

import { editObject } from './scene-store'

interface ObjectNameFieldProps {
  object: SceneObject

  /** Shown while there is no own name. */
  title: string
}

export function ObjectNameField(props: ObjectNameFieldProps) {
  const { object, title } = props

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const text = event.target.value
    const name = text === '' ? undefined : text

    editObject(object.id, (current) => {
      return { ...current, name }
    })
  }

  return (
    <label className="flex items-center gap-2 text-xs text-fg-2">
      <span className="w-14 shrink-0">Name</span>
      <Input
        value={object.name ?? ''}
        placeholder={title}
        maxLength={MAX_OBJECT_NAME}
        onChange={handleChange}
        className="h-7 min-w-0 px-1.5 text-xs placeholder:text-fg-3"
      />
    </label>
  )
}
