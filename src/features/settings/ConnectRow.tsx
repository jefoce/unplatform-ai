'use client'

import { isNil } from 'lodash-es'
import type { ReactNode } from 'react'

interface ConnectRowProps {
  name: string

  /** The account behind it, or what connecting is good for. */
  line: string
  error: string | null

  /** The buttons. */
  children: ReactNode
}

/** One account the app can connect to. */
export function ConnectRow(props: ConnectRowProps) {
  const { name, line, error, children } = props

  return (
    <div className="flex items-center gap-3">
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-fg">{name}</p>
        <p className="text-xxs text-fg-2">{line}</p>
        {!isNil(error) && <p className="text-xxs text-danger">{error}</p>}
      </div>
      {children}
    </div>
  )
}
