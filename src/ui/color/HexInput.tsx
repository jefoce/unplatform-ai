'use client'

import { type ChangeEvent, type FocusEvent, useState } from 'react'
import { isNil } from 'lodash-es'

import { hexOf } from '@/core/media/hsv'

import { Input } from '../form/Input'

interface HexInputProps {
  value: string
  onChange: (hex: string) => void
}

const FULL_LENGTH = 7

function handleFocus(event: FocusEvent<HTMLInputElement>): void {
  event.currentTarget.select()
}

/** Takes three or six digits, with or without the hash sign. A color that is not finished changes nothing yet. */
export function HexInput(props: HexInputProps) {
  const { value } = props
  const [text, setText] = useState(value.toUpperCase())

  const apply = (typed: string) => {
    const hex = hexOf(typed)

    if (!isNil(hex) && hex !== value) {
      props.onChange(hex)
    }
  }

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const typed = event.target.value.trim().toUpperCase()
    const isPlain = typed === '' || typed.startsWith('#')
    const next = isPlain ? typed : `#${typed}`

    setText(next)

    // Three digits may still become six, so they wait until the field is left.
    if (next.length === FULL_LENGTH) {
      apply(next)
    }
  }

  const handleBlur = () => {
    apply(text)
    setText((hexOf(text) ?? value).toUpperCase())
  }

  return (
    <Input
      value={text}
      onChange={handleChange}
      onFocus={handleFocus}
      onBlur={handleBlur}
      maxLength={FULL_LENGTH + 1}
      spellCheck={false}
      aria-label="Hex color"
      data-hex-input
      className="h-8 min-w-0 flex-1 text-xs tabular-nums"
    />
  )
}
