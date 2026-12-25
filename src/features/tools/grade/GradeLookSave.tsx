'use client'

import { type ChangeEvent, type KeyboardEvent, useState } from 'react'
import { toast } from 'sonner'
import { mutate } from 'swr'

import type { Grade } from '@/core/grade/grade'
import { LOOK_NAME_MAX } from '@/core/grade/looks'
import { GRADE_LOOKS_KEY, saveGradeLook } from '@/lib/api/grades'
import { toastError } from '@/lib/notify'
import { useAsyncAction } from '@/lib/use-async-action'
import { useBoolean } from '@/lib/use-boolean'
import { Button } from '@/ui/Button'
import { Input } from '@/ui/form/Input'

interface GradeLookSaveProps {
  grade: Grade
}

/**
 * Names the current sliders and keeps them as a look for both tabs.
 */
export function GradeLookSave(props: GradeLookSaveProps) {
  const { grade } = props
  const naming = useBoolean(false)
  const [name, setName] = useState('')

  const save = useAsyncAction(async () => {
    try {
      await saveGradeLook({ name: name.trim(), grade })
      await mutate(GRADE_LOOKS_KEY)
      toast.success('Look saved')
      naming.off()
      setName('')
    } catch (error) {
      toastError(error)
    }
  })

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
    if (event.key === 'Enter' && name.trim() !== '') {
      event.preventDefault()
      void save.run()
    }

    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      naming.off()
    }
  }

  const handleName = (event: ChangeEvent<HTMLInputElement>): void => {
    setName(event.currentTarget.value)
  }

  const handleSave = (): void => {
    void save.run()
  }

  if (!naming.value) {
    return (
      <Button variant="ghost" size="sm" className="h-6 px-2" data-grade-save onClick={naming.on}>
        Save look
      </Button>
    )
  }

  return (
    <div className="flex items-center gap-1" onKeyDown={handleKeyDown}>
      <Input
        value={name}
        onChange={handleName}
        maxLength={LOOK_NAME_MAX}
        placeholder="Name"
        aria-label="Look name"
        autoFocus
        className="h-6 w-28 text-xs"
      />
      <Button
        variant="soft"
        size="sm"
        className="h-6 px-2"
        loading={save.isRunning}
        disabled={name.trim() === ''}
        onClick={handleSave}
      >
        Save
      </Button>
    </div>
  )
}
