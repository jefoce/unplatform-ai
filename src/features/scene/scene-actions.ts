import { isNil } from 'lodash-es'

import type { BodyPose, HandSide, PoseJoint } from '@/core/scene/body-pose'
import { heldBody } from '@/core/scene/body-rest'
import type { Vec3 } from '@/core/scene/camera-moves'
import type { CharacterBody } from '@/core/scene/character-body'
import { CLIP_START, type SceneMode } from '@/core/scene/clip'
import { keptOnFloor } from '@/core/scene/floor-contact'
import { withinJoints } from '@/core/scene/joint-limits'
import { keyedTransform } from '@/core/scene/object-motion'
import { changeBody, setFace, setPose, toggleKey } from '@/core/scene/scene-edits'
import { originTransform, type SceneObject } from '@/core/scene/scene-object'
import type { FaceWeights } from '@/core/scene/scene-preset'
import { characterParts, type SceneTemplate } from '@/core/scene/scene-templates'
import { toStill } from '@/core/scene/still-shot'

import { toggleCameraKeyHere } from './camera-actions'
import {
  editObject,
  editScene,
  type PanelTab,
  type SceneTrack,
  selectedObject,
  useSceneStore,
} from './scene-store'
import type { SceneTool } from './scene-tools'
import { insertObjects } from './selection-actions'

const SPOT_GAP = 1.2

/** The closest place around `center` where nothing starts yet. */
function freeSpot(center: Vec3): Vec3 {
  const taken = useSceneStore.getState().document.objects.map((object) => {
    return keyedTransform(object, CLIP_START).position
  })

  for (let ring = 0; ring < 6; ring += 1) {
    for (let step = 0; step < Math.max(1, ring * 6); step += 1) {
      const angle = (step / Math.max(1, ring * 6)) * Math.PI * 2

      const spot: Vec3 = [
        center[0] + Math.sin(angle) * ring * SPOT_GAP,
        0,
        center[2] + Math.cos(angle) * ring * SPOT_GAP,
      ]

      const isFree = taken.every((place) => {
        return Math.hypot(place[0] - spot[0], place[2] - spot[2]) > SPOT_GAP * 0.8
      })

      if (isFree) {
        return spot
      }
    }
  }

  return center
}

export function addItem(itemId: string, center: Vec3): void {
  const position = freeSpot(center)

  const object: SceneObject = {
    id: crypto.randomUUID(),
    itemId,
    color: 'grey',
    keys: [{ at: 0, ...originTransform(position) }],
    isSmooth: false,
    isCurved: true,
    isFacingPath: true,
    loop: 'none',
    ...characterParts(itemId),
  }

  insertObjects([object])
}

/** Replaces the objects and the view. In one-shot scenes nobody is caught mid-step. */
export function loadTemplate(template: SceneTemplate): void {
  const { framing, objects } = template

  editScene(`template:${template.id}`, (document) => {
    const { move, format, look, light } = document
    const next = { move, format, look, light, framing, objects }

    if (document.format.mode === 'still') {
      return toStill(next, 0)
    }

    return next
  })

  useSceneStore.setState({ selectedId: null, alsoIds: [], joint: null, at: 0, view: 'shot' })
}

/** One shot freezes the moment under the playhead. Going back to a clip keeps that pose. */
export function setMode(mode: SceneMode): void {
  const { at } = useSceneStore.getState()

  editScene('mode', (document) => {
    if (mode === 'still') {
      return toStill(document, at)
    }

    return { ...document, format: { ...document.format, mode } }
  })

  useSceneStore.setState({ at: 0, isPlaying: false, joint: null })
}

/** The selected mannequin, or the first one in the scene. */
function pickCharacter(): void {
  const { document } = useSceneStore.getState()

  if (!isNil(selectedObject()?.body)) {
    useSceneStore.setState({ alsoIds: [] })

    return
  }

  const first = document.objects.find((object) => {
    return !isNil(object.body)
  })

  useSceneStore.setState({ selectedId: first?.id ?? null, alsoIds: [], joint: null })
}

const TAB_TRACKS = {
  add: 'move',
  edit: 'move',
  face: 'face',
  camera: 'camera',
} satisfies Record<Exclude<PanelTab, 'pose'>, SceneTrack>

export function openTab(tab: PanelTab): void {
  const { tool, tab: previous } = useSceneStore.getState()

  // The face panel moved the view up close. Leaving it goes back to the camera.
  if (previous === 'face' && tab !== 'face') {
    useSceneStore.setState({ view: 'shot' })
  }

  if (tab === 'pose' || tab === 'face') {
    pickCharacter()
  }

  if (tab === 'pose') {
    useSceneStore.setState({ tab, tool: 'pose', track: 'pose', isPlaying: false })

    return
  }

  const nextTool = tool === 'pose' ? 'translate' : tool
  const track = TAB_TRACKS[tab]

  useSceneStore.setState({ tab, track, joint: null, tool: nextTool })
}

export function pickTool(tool: SceneTool): void {
  if (tool === 'pose') {
    openTab('pose')

    return
  }

  const { tab } = useSceneStore.getState()

  useSceneStore.setState({ tool, joint: null, isPlaying: false })

  if (tab === 'pose' || tab === 'face') {
    useSceneStore.setState({ tab: 'edit', track: 'move' })
  }
}

export function pickJoint(joint: PoseJoint | null): void {
  useSceneStore.setState({ joint })
}

/** A face or a voice changes nothing that stands on the floor. */
function isSameShape(before: CharacterBody | undefined, after: CharacterBody | undefined): boolean {
  return before?.poseKeys === after?.poseKeys && before?.build === after?.build
}

export function editBody(change: (body: CharacterBody) => CharacterBody): void {
  const { selectedId, isAboveFloor } = useSceneStore.getState()

  if (isNil(selectedId)) {
    return
  }

  editObject(selectedId, (object) => {
    const changed = changeBody(object, change)

    if (!isAboveFloor || isSameShape(object.body, changed.body)) {
      return changed
    }

    return keptOnFloor(object, changed)
  })
}

/** `moving` is the side the user moved. It gives way when left and right meet. */
export function poseSelected(pose: BodyPose, moving: HandSide = 'left'): void {
  const { at } = useSceneStore.getState()
  const build = selectedObject()?.body?.build

  editBody(setPose(at, heldBody({ pose: withinJoints(pose), build, moving })))
}

export function faceSelected(weights: FaceWeights): void {
  editBody(setFace(useSceneStore.getState().at, weights))
}

/** Adds a key on the open track, or removes the one under the playhead. */
export function toggleKeyHere(): void {
  const { selectedId, track, at, document } = useSceneStore.getState()
  const clipSeconds = document.format.seconds

  if (track === 'camera') {
    toggleCameraKeyHere()

    return
  }

  if (!isNil(selectedId)) {
    editObject(selectedId, (object) => {
      return toggleKey(object, { track, at, clipSeconds })
    })
  }
}

/** Opens the panel that edits a track. */
export function openTrack(track: SceneTrack): void {
  const tabs = { move: 'edit', pose: 'pose', face: 'face', camera: 'camera' } as const

  openTab(tabs[track])
}
