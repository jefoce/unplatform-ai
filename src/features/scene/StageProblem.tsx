'use client'

import { Button } from '@/ui/Button'

interface StageProblemProps {
  text: string
  onReload: () => void
}

/** Covers the picture when it cannot be drawn. The scene itself is safe. */
export function StageProblem(props: StageProblemProps) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 text-center">
      <p role="alert">{props.text}</p>
      <Button size="sm" variant="soft" onClick={props.onReload}>
        Reload the picture
      </Button>
    </div>
  )
}
