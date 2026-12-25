'use client'

import { isEmpty } from 'lodash-es'

import { Button } from '@/ui/Button'

import { type SharedStyle, shareStyle } from '../editor-commands'
import { useEditorStore } from '../editor-store'

interface ShareButtonProps {
  style: SharedStyle
}

/** Copies one group of settings to more clips. */
export function ShareButton(props: ShareButtonProps) {
  const { style } = props

  const isAlone = useEditorStore((state) => {
    return isEmpty(state.extraIds)
  })

  const label = isAlone ? 'Use on all clips' : 'Use on picked clips'

  const handleClick = () => {
    shareStyle(style)
  }

  return (
    <Button
      size="sm"
      variant="ghost"
      className="-mr-3"
      onClick={handleClick}
      data-share-style={style}
    >
      {label}
    </Button>
  )
}
