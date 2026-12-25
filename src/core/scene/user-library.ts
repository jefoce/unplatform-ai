import { z } from 'zod'

import { ExpressionPresetSchema, PosePresetSchema } from './scene-preset'

const MAX_SAVED = 100

/** What the user saved to use again. Newest first. */
export const UserLibrarySchema = z.object({
  poses: z.array(PosePresetSchema).max(MAX_SAVED),
  expressions: z.array(ExpressionPresetSchema).max(MAX_SAVED),
})

export type UserLibrary = z.infer<typeof UserLibrarySchema>

export type SavedKind = keyof UserLibrary

export const EMPTY_LIBRARY: UserLibrary = { poses: [], expressions: [] }

interface Named {
  title: string
}

/** "Pose 3": the first number no saved item uses. */
export function nextTitle(word: string, saved: readonly Named[]): string {
  const taken = new Set(
    saved.map((item) => {
      return item.title
    }),
  )

  let number = 1

  while (taken.has(`${word} ${String(number)}`)) {
    number += 1
  }

  return `${word} ${String(number)}`
}
