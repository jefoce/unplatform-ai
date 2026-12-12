import { isKeyOf } from '../../guards'

export const MASK_KEY_ACTIONS = [
  'segment',
  'brush',
  'circle',
  'rectangle',
  'erase',
  'hand',
  'invert',
  'size-down',
  'size-up',
  'undo',
  'redo',
  'delete',
] as const

export type MaskKeyAction = (typeof MASK_KEY_ACTIONS)[number]

const KEY_BINDINGS = {
  s: 'segment',
  b: 'brush',
  o: 'circle',
  r: 'rectangle',
  e: 'erase',
  h: 'hand',
  i: 'invert',
  '[': 'size-down',
  ']': 'size-up',
  delete: 'delete',
  backspace: 'delete',
} as const satisfies Record<string, MaskKeyAction>

export interface MaskKeyTarget {
  tagName: string
  isContentEditable: boolean
}

export interface MaskKeyEvent {
  key: string
  metaKey: boolean
  ctrlKey: boolean
  shiftKey: boolean
  target: MaskKeyTarget | null
}

function isEditableTarget(target: MaskKeyTarget | null): boolean {
  if (!target) {
    return false
  }

  if (target.isContentEditable) {
    return true
  }

  const tagName = target.tagName.toUpperCase()

  return tagName === 'INPUT' || tagName === 'TEXTAREA'
}

/**
 * Maps a keyboard event to a mask action.
 * Returns null for editable targets, unknown keys and stray command shortcuts.
 */
export function resolveMaskKey(event: MaskKeyEvent): MaskKeyAction | null {
  if (isEditableTarget(event.target)) {
    return null
  }

  const key = event.key.toLowerCase()
  const isCommand = event.metaKey || event.ctrlKey

  if (isCommand) {
    if (key !== 'z') {
      return null
    }

    if (event.shiftKey) {
      return 'redo'
    }

    return 'undo'
  }

  if (!isKeyOf(KEY_BINDINGS, key)) {
    return null
  }

  return KEY_BINDINGS[key]
}
