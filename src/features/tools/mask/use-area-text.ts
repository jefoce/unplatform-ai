'use client'

import {
  type ChangeEvent,
  type KeyboardEvent,
  type RefCallback,
  useCallback,
  useEffect,
  useState,
} from 'react'
import { isNil } from 'lodash-es'

import { areaText } from '@/core/mask/prompt'

import type { MaskAreaItem } from './mask-area-model'
import { useMaskTextLockStore } from './mask-text-lock-store'

interface UseAreaTextParams {
  area: MaskAreaItem
  onSetPrompt: (id: string, prompt: string) => void
}

export interface AreaTextState {
  isOpen: boolean
  hasText: boolean
  onOpenChange: (isNextOpen: boolean) => void
  value: string
  draft: string
  placeholder: string
  textRef: RefCallback<HTMLTextAreaElement>
  onChange: (event: ChangeEvent<HTMLTextAreaElement>) => void
  onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void
}

/**
 * Draft text for one area. Opens with the stored text or its default body.
 */
export function useAreaText(params: UseAreaTextParams): AreaTextState {
  const { area, onSetPrompt } = params
  const [isOpen, setIsOpen] = useState(false)

  const setAreaOpen = useMaskTextLockStore((state) => {
    return state.setAreaOpen
  })

  useEffect(() => {
    if (!isOpen) {
      return
    }

    setAreaOpen(area.id, true)

    return () => {
      setAreaOpen(area.id, false)
    }
  }, [area.id, isOpen, setAreaOpen])

  const [draft, setDraft] = useState('')
  const text = areaText({ prompt: area.prompt ?? '', refId: area.refId })

  // The content mounts after isOpen flips, so the attach is the first time the
  // field exists. Focus there and leave the caret after the prefilled text.
  const textRef = useCallback<RefCallback<HTMLTextAreaElement>>(
    (node) => {
      if (isNil(node) || !isOpen) {
        return
      }

      node.focus()
      node.setSelectionRange(node.value.length, node.value.length)
    },
    [isOpen],
  )

  const onOpenChange = (isNextOpen: boolean) => {
    if (isNextOpen) {
      setDraft(areaText({ prompt: area.prompt ?? '', refId: area.refId }).value)
    }

    setIsOpen(isNextOpen)
  }

  const onChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    setDraft(event.target.value)
    onSetPrompt(area.id, event.target.value)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault()
      setIsOpen(false)
    }
  }

  return {
    isOpen,
    hasText: text.isCustom,
    onOpenChange,
    value: text.value,
    draft,
    placeholder: text.placeholder,
    textRef,
    onChange,
    onKeyDown,
  }
}
