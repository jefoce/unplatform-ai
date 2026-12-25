'use client'

import { create } from 'zustand'

/** `clipId` is the clip whose mask is moved on the player, in place of the clip itself. */
interface MaskEditState {
  clipId: string | null
}

export const useMaskEdit = create<MaskEditState>(() => {
  return { clipId: null }
})

export function editMaskOf(clipId: string | null): void {
  useMaskEdit.setState({ clipId })
}
