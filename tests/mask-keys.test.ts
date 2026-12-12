import { describe, expect, it } from 'vitest'

import {
  MASK_KEY_ACTIONS,
  type MaskKeyAction,
  type MaskKeyEvent,
  type MaskKeyTarget,
  resolveMaskKey,
} from '@/core/tools/mask/mask-keys'

interface KeyEventParams {
  key: string
  metaKey?: boolean
  ctrlKey?: boolean
  shiftKey?: boolean
  target?: MaskKeyTarget
}

const BODY: MaskKeyTarget = { tagName: 'BODY', isContentEditable: false }

function keyEvent(params: KeyEventParams): MaskKeyEvent {
  return {
    key: params.key,
    metaKey: params.metaKey ?? false,
    ctrlKey: params.ctrlKey ?? false,
    shiftKey: params.shiftKey ?? false,
    target: params.target ?? BODY,
  }
}

describe('mask keys', () => {
  it('maps the direct tool keys', () => {
    const bindings = [
      ['s', 'segment'],
      ['b', 'brush'],
      ['e', 'erase'],
      ['h', 'hand'],
      ['i', 'invert'],
      ['[', 'size-down'],
      [']', 'size-up'],
    ] as const

    for (const [key, action] of bindings) {
      expect(resolveMaskKey(keyEvent({ key }))).toBe(action)
      expect(MASK_KEY_ACTIONS).toContain(action)
    }
  })

  it('accepts uppercase letters', () => {
    expect(resolveMaskKey(keyEvent({ key: 'S' }))).toBe('segment')
    expect(resolveMaskKey(keyEvent({ key: 'B' }))).toBe('brush')
  })

  it('maps the delete keys', () => {
    expect(resolveMaskKey(keyEvent({ key: 'Delete' }))).toBe('delete')
    expect(resolveMaskKey(keyEvent({ key: 'Backspace' }))).toBe('delete')
    expect(MASK_KEY_ACTIONS).toContain('delete')
  })

  it('maps undo and redo on both command keys', () => {
    expect(resolveMaskKey(keyEvent({ key: 'z', metaKey: true }))).toBe('undo')
    expect(resolveMaskKey(keyEvent({ key: 'z', ctrlKey: true }))).toBe('undo')
    expect(resolveMaskKey(keyEvent({ key: 'z', metaKey: true, shiftKey: true }))).toBe('redo')
    expect(resolveMaskKey(keyEvent({ key: 'z', ctrlKey: true, shiftKey: true }))).toBe('redo')
  })

  it('ignores other command shortcuts', () => {
    const directKeys: MaskKeyAction[] = ['segment', 'brush', 'erase', 'hand', 'invert']

    expect(directKeys).toHaveLength(5)

    expect(resolveMaskKey(keyEvent({ key: 's', metaKey: true }))).toBeNull()
    expect(resolveMaskKey(keyEvent({ key: 'b', ctrlKey: true }))).toBeNull()
    expect(resolveMaskKey(keyEvent({ key: 'i', metaKey: true, shiftKey: true }))).toBeNull()
  })

  it('ignores events inside inputs, textareas and editable content', () => {
    const targets: MaskKeyTarget[] = [
      { tagName: 'INPUT', isContentEditable: false },
      { tagName: 'TEXTAREA', isContentEditable: false },
      { tagName: 'DIV', isContentEditable: true },
    ]

    for (const target of targets) {
      expect(resolveMaskKey(keyEvent({ key: 's', target }))).toBeNull()
      expect(resolveMaskKey(keyEvent({ key: 'z', metaKey: true, target }))).toBeNull()
    }
  })

  it('ignores unknown keys', () => {
    expect(resolveMaskKey(keyEvent({ key: 'q' }))).toBeNull()
    expect(resolveMaskKey(keyEvent({ key: 'Enter' }))).toBeNull()
  })
})
