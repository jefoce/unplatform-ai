'use client'

import { create } from 'zustand'

interface EditorDragStore {
  isEditorOpen: boolean
  isDragging: boolean
  setEditorOpen: (isOpen: boolean) => void
  setDragging: (isDragging: boolean) => void
}

/**
 * One signal shared by the mask editors and the window drop gate.
 */
export const useEditorDragStore = create<EditorDragStore>((set) => {
  return {
    isEditorOpen: false,
    isDragging: false,
    setEditorOpen: (isOpen) => {
      set({ isEditorOpen: isOpen })
    },
    setDragging: (isDragging) => {
      set({ isDragging })
    },
  }
})
