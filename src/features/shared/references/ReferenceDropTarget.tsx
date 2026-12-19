'use client'

import type { ReactNode, RefObject } from 'react'

import { usePointerDropTarget } from '@/ui/use-pointer-drag'

import { acceptsReferenceDrop } from '../drop-reference'

interface ReferenceDropTargetProps {
  containerRef: RefObject<HTMLDivElement | null>
  onDrop: (payload: unknown) => void
  children: ReactNode
}

/**
 * Registers a reference area as the drop target for history records and picker tiles.
 */
export function ReferenceDropTarget(props: ReferenceDropTargetProps) {
  const { containerRef, children } = props

  usePointerDropTarget({
    ref: containerRef,
    accepts: acceptsReferenceDrop,
    onDrop: props.onDrop,
  })

  return <>{children}</>
}
