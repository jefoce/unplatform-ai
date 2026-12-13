'use client'

import {
  type ChangeEvent,
  type KeyboardEvent,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from 'react'
import { isNil } from 'lodash-es'

import { areaText } from '@/core/mask/prompt'

import type { MaskAreaItem } from './mask-area-model'

interface UseAreaTextParams {
  area: MaskAreaItem
  onSetPrompt: (id: string, prompt: string) => void
}

export interface AreaTextState {
  isOpen: boolean
  isCustom: boolean
  onOpenChange: (isNextOpen: boolean) => void
  value: string
  draft: string
  placeholder: string
  textRef: RefObject<HTMLTextAreaElement | null>
  onChange: (event: ChangeEvent<HTMLTextAreaElement>) => void
  onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void
}

/**
 * Draft text for one area. Opens with the stored text or its default body.
 */
export function useAreaText(params: UseAreaTextParams): AreaTextState {
  const { area, onSetPrompt } = params
  const [isOpen, setIsOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const textRef = useRef<HTMLTextAreaElement>(null)
  const text = areaText({ prompt: area.prompt, refId: area.refId })

  useEffect(() => {
    if (!isOpen) {
      return
    }

    const node = textRef.current

    if (isNil(node)) {
      return
    }

    node.focus()
    node.setSelectionRange(node.value.length, node.value.length)
  }, [isOpen])

  const onOpenChange = (isNextOpen: boolean) => {
    if (isNextOpen) {
      setDraft(areaText({ prompt: area.prompt, refId: area.refId }).value)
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
    isCustom: text.isCustom,
    onOpenChange,
    value: text.value,
    draft,
    placeholder: text.placeholder,
    textRef,
    onChange,
    onKeyDown,
  }
}
