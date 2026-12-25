'use client'

import { Button } from '@/ui/Button'

import type { SharedStyle } from '../style-commands'
import { ShareButton } from './ShareButton'

interface StyleActionsProps {
  style: SharedStyle
  canPaste: boolean
  onCopy: () => void
  onPaste: () => void
}

/** Copy and paste of one group of settings, next to the button for all clips. */
export function StyleActions(props: StyleActionsProps) {
  const { style } = props

  return (
    <div className="flex items-center">
      <Button size="sm" variant="ghost" onClick={props.onCopy} data-style-copy={style}>
        Copy
      </Button>
      <Button
        size="sm"
        variant="ghost"
        disabled={!props.canPaste}
        onClick={props.onPaste}
        data-style-paste={style}
      >
        Paste
      </Button>
      <ShareButton style={style} />
    </div>
  )
}
