'use client'

import { type ChangeEvent, useEffect, useRef } from 'react'
import { Pipette } from 'lucide-react'

import { FILL_COLORS } from '@/core/editor/colors'
import { cn } from '@/lib/cn'

import { useEditorStore } from '../editor-store'

interface ColorFieldProps {
  label: string
  value: string

  /** Quick picks next to the free choice. */
  hasSwatches?: boolean
  onChange: (color: string) => void
}

/** Color picker with quick picks. One visit to the picker is one undo step. */
export function ColorField(props: ColorFieldProps) {
  const { label, value, hasSwatches = true } = props
  const input = useRef<HTMLInputElement>(null)

  const commit = useEditorStore((state) => {
    return state.commit
  })

  useEffect(() => {
    const element = input.current

    // The real `change` event means that the picker closed. WebKit gives this input no focus,
    // so there is no blur to wait for, and React sends `input` events as `onChange`.
    element?.addEventListener('change', commit)

    return () => {
      element?.removeEventListener('change', commit)
      commit()
    }
  }, [commit])

  const handleInput = (event: ChangeEvent<HTMLInputElement>) => {
    props.onChange(event.target.value)
  }

  return (
    <div className="flex items-center gap-1.5">
      <label
        title={label}
        className="relative flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-chip border border-line-strong"
        style={{ backgroundColor: value }}
      >
        <Pipette size={13} className="text-fg mix-blend-difference" aria-hidden />
        <input
          ref={input}
          type="color"
          aria-label={label}
          value={value}
          onChange={handleInput}
          className="absolute inset-0 size-full cursor-pointer opacity-0"
        />
      </label>
      {hasSwatches &&
        FILL_COLORS.map((color) => {
          const handlePick = () => {
            props.onChange(color)
            commit()
          }

          return (
            <button
              key={color}
              type="button"
              aria-label={`${label} ${color}`}
              aria-pressed={color === value}
              onClick={handlePick}
              className={cn(
                'size-6 shrink-0 rounded-full border border-line-strong',
                color === value && 'ring-2 ring-accent',
              )}
              style={{ backgroundColor: color }}
            />
          )
        })}
    </div>
  )
}
