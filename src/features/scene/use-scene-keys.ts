'use client'

import { useEffect } from 'react'
import { clamp, isNil } from 'lodash-es'

import { clipFrames } from '@/core/scene/clip'

import { toggleFloor } from './floor-actions'
import { hasOwnKey, isOutsideBuilder, isTextField, keyName, keyTarget } from './key-target'
import { pickJoint, pickTool, toggleKeyHere } from './scene-actions'
import { redoScene, undoScene, useSceneStore } from './scene-store'
import type { SceneTool } from './scene-tools'
import { deleteSelected, duplicateSelected, selectAll, selectObject } from './selection-actions'

type KeyAction = () => void

function deselect(): void {
  const { joint } = useSceneStore.getState()

  if (isNil(joint)) {
    selectObject(null)
  } else {
    pickJoint(null)
  }
}

function toolKey(tool: SceneTool): KeyAction {
  return () => {
    pickTool(tool)
  }
}

export function togglePlay(): void {
  useSceneStore.setState({ isPlaying: !useSceneStore.getState().isPlaying })
}

export function toggleView(): void {
  const view = useSceneStore.getState().view === 'shot' ? 'free' : 'shot'

  useSceneStore.setState({ view })
}

export function toggleSnap(): void {
  useSceneStore.setState({ isSnapping: !useSceneStore.getState().isSnapping })
}

function frameKey(step: number): KeyAction {
  return () => {
    const { at, document } = useSceneStore.getState()
    const last = clipFrames(document.format) - 1

    useSceneStore.setState({
      at: clamp((Math.round(at * last) + step) / last, 0, 1),
      isPlaying: false,
    })
  }
}

type KeyMap = Partial<Record<string, KeyAction>>

const PLAIN_KEYS: KeyMap = {
  w: toolKey('translate'),
  e: toolKey('rotate'),
  r: toolKey('scale'),
  p: toolKey('pose'),
  c: toggleView,
  g: toggleSnap,
  f: toggleFloor,
  delete: deleteSelected,
  backspace: deleteSelected,
}

/** One shot has no time, so these do nothing there. */
const TIME_KEYS: KeyMap = {
  k: toggleKeyHere,
  ' ': togglePlay,
  ',': frameKey(-1),
  '.': frameKey(1),
}

const COMMAND_KEYS: KeyMap = {
  z: undoScene,
  'shift+z': redoScene,
  y: redoScene,
  d: duplicateSelected,
  a: selectAll,
}

/** Holding these down keeps going. A switch that repeats would only flicker. */
const REPEATING = ['z', 'shift+z', 'y', ',', '.']

function plainAction(target: HTMLElement, key: string): KeyAction | undefined {
  if (hasOwnKey(target, key)) {
    return undefined
  }

  const isStill = useSceneStore.getState().document.format.mode === 'still'

  if (isStill) {
    return PLAIN_KEYS[key]
  }

  return PLAIN_KEYS[key] ?? TIME_KEYS[key]
}

function fieldAction(target: HTMLElement, key: string): KeyAction | undefined {
  if (key !== 'escape') {
    return undefined
  }

  // Escape leaves the field first, not the whole window.
  return () => {
    target.blur()
  }
}

/** Name of the key with Shift, for the shortcuts that need Command or Control. */
function commandName(event: KeyboardEvent): string {
  const key = keyName(event)

  if (event.shiftKey) {
    return `shift+${key}`
  }

  return key
}

function commandAction(event: KeyboardEvent): KeyAction | undefined {
  const name = commandName(event)

  if (event.repeat && !REPEATING.includes(name)) {
    return undefined
  }

  return COMMAND_KEYS[name]
}

function actionFor(event: KeyboardEvent): KeyAction | undefined {
  const target = keyTarget(event)
  const key = keyName(event)

  if (isOutsideBuilder(target) || event.altKey) {
    return undefined
  }

  if (isTextField(target)) {
    return fieldAction(target, key)
  }

  if (event.metaKey || event.ctrlKey) {
    return commandAction(event)
  }

  if (event.repeat && !REPEATING.includes(key)) {
    return undefined
  }

  // The first Escape drops the selection, the next one closes the window.
  if (key === 'escape' && !isNil(useSceneStore.getState().selectedId)) {
    return deselect
  }

  return plainAction(target, key)
}

/** Editor shortcuts. Capture on the window runs before the dialog sees the key. */
export function useSceneKeys(isEnabled: boolean): void {
  useEffect(() => {
    if (!isEnabled) {
      return
    }

    const handleKey = (event: KeyboardEvent) => {
      const action = actionFor(event)

      if (action) {
        event.preventDefault()
        event.stopImmediatePropagation()
        action()
      }
    }

    window.addEventListener('keydown', handleKey, true)

    return () => {
      window.removeEventListener('keydown', handleKey, true)
    }
  }, [isEnabled])
}
