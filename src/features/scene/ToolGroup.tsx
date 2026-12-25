import type { ReactNode } from 'react'

import { cn } from '@/lib/cn'

interface ToolGroupProps {
  label: string
  className?: string
  children: ReactNode
}

export function ToolGroup(props: ToolGroupProps) {
  return (
    <div
      role="group"
      aria-label={props.label}
      className={cn('flex items-center gap-1 rounded-control glass-control p-0.5', props.className)}
    >
      {props.children}
    </div>
  )
}
