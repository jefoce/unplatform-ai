'use client'

import { cn } from '@/lib/cn'
import { accentSurfaceClass } from '@/ui/accent-button'

import { createScene } from './new-scene-store'

/** The green of Generate at the height of the chips. Nothing is paid here, so it has no price. */
export function CreateSceneButton() {
  return (
    <button
      type="button"
      onClick={createScene}
      className={cn(
        'flex h-8 shrink-0 items-center justify-center rounded-control px-4 text-xs font-bold uppercase transition-transform duration-200',
        accentSurfaceClass(false),
      )}
    >
      Create
    </button>
  )
}
