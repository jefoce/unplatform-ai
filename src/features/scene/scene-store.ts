'use client'

import { isNil } from 'lodash-es'
import { toast } from 'sonner'
import { z } from 'zod'
import { create } from 'zustand'

import type { PoseJoint } from '@/core/scene/body-pose'
import { type SceneOutput, START_FORMAT } from '@/core/scene/clip'
import { type ClipMoment, clipMoment } from '@/core/scene/object-motion'
import type { SceneDocument } from '@/core/scene/scene-document'
import { hasTooManyKeys, type Track } from '@/core/scene/scene-edits'
import type { SceneObject } from '@/core/scene/scene-object'
import type { SceneRequest } from '@/features/shared/scene-builder-store'
import { readLocal } from '@/lib/local-store'
import { STORAGE_KEYS } from '@/lib/storage-keys'

import { keepDraft } from './scene-drafts'
import type { SceneTool, SceneView } from './scene-tools'

const UNDO_STEPS = 60

/** Changes of the same kind within this time undo as one step. */
const SAME_STEP_MS = 700

/** Lanes of the timeline: those of the selected object, and the camera. */
export type SceneTrack = Track | 'camera'

export type FaceDots = 'muscles' | 'skin'

export type PanelTab = 'add' | 'edit' | 'pose' | 'face' | 'camera'

/** `request` is what the window was opened for, `sceneId` is the open card of the 3D history, null for a new scene. */
interface SceneState {
  request: SceneRequest | null
  sceneId: string | null
  title: string | null

  /** The scene as it was last saved, to notice changes. */
  savedText: string
  document: SceneDocument
  past: SceneDocument[]
  future: SceneDocument[]
  selectedId: string | null

  /** Selected together with `selectedId`, which leads. */
  alsoIds: string[]

  /** Joint with rings on it, while posing. */
  joint: PoseJoint | null
  tab: PanelTab
  track: SceneTrack
  view: SceneView
  tool: SceneTool
  isSnapping: boolean

  /** Moving stops at the floor. Remembered on this computer. */
  isAboveFloor: boolean

  /** Dragging one half of the face moves the other half too. */
  isFaceMirrored: boolean

  /** What the dots on the face move: muscles, or the skin itself. */
  faceDots: FaceDots
  isPlaying: boolean
  output: SceneOutput

  /** Playhead, 0 to 1. */
  at: number
}

/** Keeps the open scene as a backup. */
function writeDraft(): void {
  const { sceneId, document, output } = useSceneStore.getState()

  if (!keepDraft({ sceneId, document, output })) {
    toast.warning('Your changes are not backed up. Save the scene before you close the app', {
      id: 'scene-backup',
    })
  }
}

const EMPTY_DOCUMENT: SceneDocument = {
  look: 'clay',
  light: 'day',
  format: START_FORMAT,
  framing: { target: [0, 1, 0], distance: 4, azimuthDeg: 0, elevationDeg: 0, fovDeg: 34 },
  move: { kind: 'static', amount: 0, ease: 'linear', shake: 0 },
  objects: [],
}

export const useSceneStore = create<SceneState>(() => {
  return {
    request: null,
    sceneId: null,
    title: null,
    savedText: '',
    document: EMPTY_DOCUMENT,
    past: [],
    future: [],
    selectedId: null,
    alsoIds: [],
    joint: null,
    tab: 'add',
    track: 'move',
    view: 'shot',
    tool: 'translate',
    isSnapping: true,
    isAboveFloor: readLocal(STORAGE_KEYS.sceneFloor, z.boolean()).value ?? false,
    isFaceMirrored: true,
    faceDots: 'muscles',
    isPlaying: false,
    output: 'grey',
    at: 0,
  }
})

let lastStep = { name: '', time: 0 }
let isStepHeld = false

/** The next change starts its own undo step. */
export function resetSteps(): void {
  lastStep = { name: '', time: 0 }
}

/** While the pointer is down everything it changes is one undo step, however slow the drag is. */
export function holdStep(isHeld: boolean): void {
  isStepHeld = isHeld
  resetSteps()
}

/** Changes the scene and remembers the step for undo. */
export function editScene(name: string, change: (document: SceneDocument) => SceneDocument): void {
  const { document, past } = useSceneStore.getState()
  const next = change(document)
  const now = Date.now()
  const isSoon = now - lastStep.time < SAME_STEP_MS
  const isSameStep = lastStep.name === name && (isStepHeld || isSoon)

  if (next === document) {
    return
  }

  lastStep = { name, time: now }
  useSceneStore.setState({ document: next, future: [] })

  if (!isSameStep) {
    useSceneStore.setState({ past: [...past, document].slice(-UNDO_STEPS) })
  }

  writeDraft()
}

type ObjectChange = (object: SceneObject) => SceneObject

/** Changes some objects as one undo step. Refuses what could not be saved later. */
export function editObjects(ids: readonly string[], change: ObjectChange): void {
  editScene(`object:${ids.join()}`, (document) => {
    const objects = document.objects.map((object) => {
      if (ids.includes(object.id)) {
        return change(object)
      }

      return object
    })

    if (objects.some(hasTooManyKeys)) {
      toast.error('This object has no room for more keys', { id: 'scene-keys' })

      return document
    }

    return { ...document, objects }
  })
}

export function editObject(id: string, change: ObjectChange): void {
  editObjects([id], change)
}

export function undoScene(): void {
  const { document, past, future } = useSceneStore.getState()
  const previous = past.at(-1)

  if (previous) {
    showStep(previous, { past: past.slice(0, -1), future: [document, ...future] })
  }
}

export function redoScene(): void {
  const { document, past, future } = useSceneStore.getState()
  const [next, ...rest] = future

  if (next) {
    showStep(next, { past: [...past, document], future: rest })
  }
}

function showStep(document: SceneDocument, steps: Pick<SceneState, 'past' | 'future'>): void {
  const { selectedId, alsoIds, joint } = useSceneStore.getState()

  const ids = [selectedId, ...alsoIds].filter((id): id is string => {
    return document.objects.some((object) => {
      return object.id === id
    })
  })

  const [first = null, ...others] = ids
  const isSameLead = first === selectedId
  const heldJoint = isSameLead ? joint : null

  resetSteps()

  // An object that this step takes away cannot stay selected.
  useSceneStore.setState({
    document,
    ...steps,
    selectedId: first,
    alsoIds: others,
    joint: heldJoint,
  })

  writeDraft()
}

export function useSelectedObject(): SceneObject | undefined {
  return useSceneStore((state) => {
    return state.document.objects.find((object) => {
      return object.id === state.selectedId
    })
  })
}

/** The selected mannequin, if a mannequin is selected. */
export function useSelectedCharacter(): SceneObject | undefined {
  const object = useSelectedObject()

  if (isNil(object?.body)) {
    return undefined
  }

  return object
}

export function selectedObject(): SceneObject | undefined {
  const { document, selectedId } = useSceneStore.getState()

  return document.objects.find((object) => {
    return object.id === selectedId
  })
}

/** The moment under the playhead. */
export function momentHere(): ClipMoment {
  const { at, document } = useSceneStore.getState()

  return clipMoment(at, document.format.seconds)
}

/** Moment that a change of the camera belongs to. Without camera keys it is the start. */
export function cameraMoment(state: Pick<SceneState, 'document' | 'at'>): number {
  if (isNil(state.document.cameraKeys)) {
    return 0
  }

  return state.at
}

/** Everything selected, the leading object first. */
export function selectedIds(): string[] {
  const { selectedId, alsoIds } = useSceneStore.getState()

  if (isNil(selectedId)) {
    return []
  }

  return [selectedId, ...alsoIds]
}

/** One shot has no time: no timeline, motions or camera moves. */
export function useIsStill(): boolean {
  return useSceneStore((state) => {
    return state.document.format.mode === 'still'
  })
}
