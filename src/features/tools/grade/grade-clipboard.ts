'use client'

import { create } from 'zustand'

import type { Grade } from '@/core/grade/grade'

interface GradeClipboard {
  grade: Grade | null
  copy: (grade: Grade) => void
}

/**
 * Copied grade, shared by pictures and clips until the app closes.
 */
export const useGradeClipboard = create<GradeClipboard>((set) => {
  return {
    grade: null,
    copy: (grade) => {
      set({ grade })
    },
  }
})
