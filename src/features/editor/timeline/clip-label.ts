import type { EditorClip } from '@/core/editor/types'

/** A title shows its own text, everything else its file name. */
export function clipLabel(clip: EditorClip): string {
  return clip.title?.text ?? clip.label
}
