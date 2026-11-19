'use client'

import type { ReactNode } from 'react'

import { AlphaChecker as AlphaCheckerBase } from '@/ui/AlphaChecker'

interface AlphaCheckerProps {
  className?: string
  children: ReactNode
}

/**
 * History-side name for the shared transparent-grid backdrop.
 */
export function AlphaChecker(props: AlphaCheckerProps) {
  return <AlphaCheckerBase className={props.className}>{props.children}</AlphaCheckerBase>
}
