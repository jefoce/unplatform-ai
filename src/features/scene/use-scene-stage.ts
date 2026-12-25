'use client'

import { type RefObject, useEffect, useState } from 'react'
import { isEmpty, isNil, range } from 'lodash-es'
import { Box3 } from 'three'

import { messageOf } from '@/core/errors'
import type { Vec3 } from '@/core/scene/camera-moves'
import { keyedFace } from '@/core/scene/character-body'
import { CLIP_SIZES } from '@/core/scene/clip'
import { keyedTransform } from '@/core/scene/object-motion'
import { keyedPose } from '@/core/scene/pose-bridge'
import type { SceneDocument } from '@/core/scene/scene-document'
import type { ObjectTransform } from '@/core/scene/scene-object'
import { shotCameraAt } from '@/core/scene/shot-camera'

import type { EditorState } from './editor-types'
import { drawPictures } from './picture-store'
import { faceSelected, pickJoint, poseSelected } from './scene-actions'
import { CHARACTER_URL, SceneStage } from './scene-stage'
import { selectedIds, useSceneStore } from './scene-store'
import { dragSelected, selectObject, toggleSelected } from './selection-actions'
import { MOVE_SNAP, StageEditor } from './stage-editor'

interface StageTools {
  stage: SceneStage
  editor: StageEditor
}

interface StageState {
  tools: StageTools | null
  error: string | null
}

interface StageView extends StageState {
  reload: () => void

  /** Names the canvas. A new number makes a new one. */
  attempt: number
}

/** Width of the camera picture in the free view, as a share of the whole picture. */
export const INSET_SHARE = 0.27

const PICTURES_PER_FRAME = 3

function handleSelect(id: string | null, isAdding: boolean): void {
  if (!isAdding) {
    selectObject(id)
  } else if (!isNil(id)) {
    toggleSelected(id)
  }
}

function handleFreeView(): void {
  useSceneStore.setState({ view: 'free' })
}

async function createTools(canvas: HTMLCanvasElement): Promise<StageTools> {
  const stage = await SceneStage.create(canvas, CHARACTER_URL)

  const editor = new StageEditor(stage, {
    onSelect: handleSelect,
    onTransform: dragSelected,
    onJoint: pickJoint,
    onPose: poseSelected,
    onFace: faceSelected,
    onFreeView: handleFreeView,
  })

  return { stage, editor }
}

function disposeTools(tools: StageTools | null): void {
  tools?.editor.dispose()
  tools?.stage.dispose()
}

type StoreState = ReturnType<typeof useSceneStore.getState>

/** One object already has the gizmo on it. */
function outlinedIds(state: StoreState): string[] {
  if (isEmpty(state.alsoIds) || state.isPlaying) {
    return []
  }

  return selectedIds()
}

interface HeldObject {
  id: string
  transform: ObjectTransform
}

/** The middle of the object. Feet are often outside the picture. Whole snap steps keep it on the grid. */
function gizmoLift(stage: SceneStage, held: HeldObject): number {
  const { min, max } = stage.objects.boundsOf(held.id)?.box ?? new Box3()
  const middle = ((min.y + max.y) / 2) * held.transform.scale[1]

  if (!Number.isFinite(middle)) {
    return 0
  }

  return Math.round(middle / MOVE_SNAP) * MOVE_SNAP
}

const PATH_STEPS = 48

/** Where the camera is during the clip. Hand shake would only make the line fuzzy. */
function cameraPath(stage: SceneStage, document: SceneDocument): Vec3[] {
  const steady = { ...document, move: { ...document.move, shake: 0 } }

  return range(PATH_STEPS + 1).map((step) => {
    return shotCameraAt(steady, stage.momentAt(step / PATH_STEPS)).position
  })
}

function editorState(stage: SceneStage, state: StoreState): EditorState {
  const { document, view, tool, isSnapping, isPlaying, joint, selectedId, at, tab } = state
  const { isFaceMirrored: isMirrored, faceDots } = state

  const selected = document.objects.find((object) => {
    return object.id === selectedId
  })

  const plain: EditorState = {
    view,
    tool,
    isSnapping,
    joint,
    transform: null,
    lift: 0,
    posing: null,
    facing: null,
    outlined: outlinedIds(state),
    path: cameraPath(stage, document),
  }

  if (!selected || isPlaying) {
    return plain
  }

  const character = stage.objects.character(selected.id)

  if (tab === 'face' && character && selected.body) {
    const clipSeconds = document.format.seconds
    const weights = keyedFace(selected.body, { at, clipSeconds })
    const pose = keyedPose(selected.body, stage.momentAt(at))

    return {
      ...plain,
      facing: { character, weights, pose, isMirrored, isPulling: faceDots === 'skin' },
    }
  }

  if (tool === 'pose' && character && selected.body) {
    return { ...plain, posing: { character, pose: keyedPose(selected.body, stage.momentAt(at)) } }
  }

  const transform = keyedTransform(selected, stage.momentAt(at))

  return { ...plain, transform, lift: gizmoLift(stage, { id: selected.id, transform }) }
}

/** Shows the current store state: scene, gizmo and view. */
function showState(tools: StageTools): void {
  const { stage, editor } = tools
  const state = useSceneStore.getState()
  const { document, output, at } = state

  stage.resize(CLIP_SIZES[document.format.aspect])
  stage.apply({ document, output })
  stage.setMoment(stage.momentAt(at))
  editor.apply(editorState(stage, state))
}

/** Loads the stage once, then draws it every frame until `isPaused`. */
export function useSceneStage(
  canvasRef: RefObject<HTMLCanvasElement | null>,
  isPaused: boolean,
): StageView {
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<StageState>({ tools: null, error: null })
  const { tools } = state

  useEffect(() => {
    const canvas = canvasRef.current
    let isGone = false
    let created: StageTools | null = null

    if (isNil(canvas)) {
      return
    }

    const handleLost = (event: Event) => {
      event.preventDefault()
      setState({ tools: null, error: 'The graphics card was reset.' })
    }

    canvas.addEventListener('webglcontextlost', handleLost)

    createTools(canvas)
      .then((next) => {
        if (isGone) {
          disposeTools(next)

          return
        }

        created = next
        setState({ tools: next, error: null })
      })
      .catch((error: unknown) => {
        if (!isGone) {
          setState({ tools: null, error: messageOf(error) })
        }
      })

    return () => {
      isGone = true
      canvas.removeEventListener('webglcontextlost', handleLost)
      disposeTools(created)
    }
  }, [canvasRef, attempt])

  useEffect(() => {
    if (isNil(tools) || isPaused) {
      return
    }

    return runLoop(tools)
  }, [tools, isPaused])

  /** A new canvas, because a lost one never draws again reliably. */
  const reload = () => {
    setState({ tools: null, error: null })
    setAttempt(attempt + 1)
  }

  return { ...state, attempt, reload }
}

/** Grey while flying around, with the real output in the corner. */
function drawView(tools: StageTools): void {
  const { stage, editor } = tools
  const { view, output, tab, isPlaying } = useSceneStore.getState()

  if (view === 'shot') {
    stage.showOutput(output)
    editor.draw(isPlaying || output !== 'grey' || tab === 'camera')

    return
  }

  stage.showOutput('grey')
  editor.draw(false)
  stage.showOutput(output)
  stage.drawInset(INSET_SHARE)
}

function runLoop(tools: StageTools): () => void {
  let request = 0
  let last = performance.now()

  tools.editor.setEnabled(true)
  showState(tools)

  const unsubscribe = useSceneStore.subscribe((state, previous) => {
    const isOnlyTime = state.at !== previous.at && state.document === previous.document

    if (!isOnlyTime || !state.isPlaying) {
      showState(tools)
    }
  })

  const loop = (now: number) => {
    const { isPlaying, at, document } = useSceneStore.getState()
    const passed = (now - last) / 1000 / document.format.seconds

    last = now

    if (isPlaying) {
      useSceneStore.setState({ at: (at + passed) % 1 })
    }

    drawPictures(tools.stage.thumbnails, PICTURES_PER_FRAME)
    tools.stage.setMoment(tools.stage.momentAt(useSceneStore.getState().at))
    drawView(tools)
    request = requestAnimationFrame(loop)
  }

  request = requestAnimationFrame(loop)

  return () => {
    unsubscribe()
    cancelAnimationFrame(request)
    tools.editor.setEnabled(false)
  }
}
