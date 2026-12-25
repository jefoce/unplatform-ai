'use client'

import { Button } from '@/ui/Button'

interface NeedsObjectProps {
  text: string
  action: string
  onAct: () => void
}

/** Says what is missing and offers the one step that fixes it. */
export function NeedsObject(props: NeedsObjectProps) {
  return (
    <div className="flex flex-col items-start gap-3 p-3">
      <p className="text-xs text-fg-2">{props.text}</p>
      <Button size="sm" variant="soft" onClick={props.onAct}>
        {props.action}
      </Button>
    </div>
  )
}
