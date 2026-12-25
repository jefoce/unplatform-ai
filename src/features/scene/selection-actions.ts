import { identity, isEmpty, isEqual, isNil } from 'lodash-es'
import { toast } from 'sonner'

import { lowestPoint, RESTING } from '@/core/scene/floor-contact'
import { MANNEQUIN_ID } from '@/core/scene/library'
import { moveAlong, placeObject, shiftObject, steadyTurn } from '@/core/scene/object-edits'
import { keyedTransform } from '@/core/scene/object-motion'
import {
  limitTransform,
  MAX_SCENE_OBJECTS,
  type ObjectTransform,
  type SceneObject,
} from '@/core/scene/scene-object'

import {
  editObjects,
  editScene,
  momentHere,
  selectedIds,
  selectedObject,
  useSceneStore,
} from './scene-store'

/** Adds objects as one undo step and selects them. False when the scene is full. */
export function insertObjects(objects: readonly SceneObject[]): boolean {
  const [first, ...others] = objects
  const count = useSceneStore.getState().document.objects.length + objects.length

  if (!first) {
    return false
  }

  if (count > MAX_SCENE_OBJECTS) {
    toast.error(`A scene holds up to ${String(MAX_SCENE_OBJECTS)} objects`)

    return false
  }

  editScene(`add:${first.id}`, (document) => {
    return { ...document, objects: [...document.objects, ...objects] }
  })

  useSceneStore.setState({
    selectedId: first.id,
    alsoIds: others.map((object) => {
      return object.id
    }),
  })

  return true
}

const PERSON_STEP = 0.8

export function duplicateSelected(): void {
  const { document } = useSceneStore.getState()
  const ids = selectedIds()

  const sources = document.objects.filter((object) => {
    return ids.includes(object.id)
  })

  // Several objects move by the same step, so their layout stays.
  const steps = sources.map((source) => {
    const step = source.itemId === MANNEQUIN_ID ? PERSON_STEP : 1

    return step * (source.keys[0]?.scale[0] ?? 1)
  })

  const meters = Math.max(0, ...steps)

  insertObjects(
    sources.map((source) => {
      return { ...shiftObject(source, meters), id: crypto.randomUUID(), name: undefined }
    }),
  )
}

function deleteObjects(ids: readonly string[]): void {
  editScene(`delete:${ids.join()}`, (document) => {
    return {
      ...document,
      objects: document.objects.filter((object) => {
        return !ids.includes(object.id)
      }),
    }
  })

  const { selectedId, alsoIds } = useSceneStore.getState()

  if (!isNil(selectedId) && ids.includes(selectedId)) {
    selectObject(null)

    return
  }

  useSceneStore.setState({
    alsoIds: alsoIds.filter((id) => {
      return !ids.includes(id)
    }),
  })
}

export function deleteObject(id: string): void {
  deleteObjects([id])
}

export function deleteSelected(): void {
  const ids = selectedIds()

  if (!isEmpty(ids)) {
    deleteObjects(ids)
  }
}

/** Rings turn by angles that jump. Typed numbers stay as typed. */
export function dragSelected(transform: ObjectTransform): void {
  const lead = selectedObject()

  if (lead) {
    const turnDeg = steadyTurn(transform.turnDeg, keyedTransform(lead, momentHere()).turnDeg)

    transformSelected({ ...transform, turnDeg })
  }
}

interface PlaceSelectedParams {
  lead: SceneObject
  at: number
  before: ObjectTransform
  after: ObjectTransform
}

/** One selected object after the leading one moved. */
function placedWith(params: PlaceSelectedParams): (object: SceneObject) => SceneObject {
  const { lead, at, before, after } = params
  const isTurned = Math.abs(before.turnDeg[1] - after.turnDeg[1]) > 0.01

  return (object) => {
    let placed = moveAlong({ object, time: momentHere(), before, after })

    if (object.id === lead.id) {
      placed = placeObject({ object, at, transform: after })
    }

    // Turning a moving object by hand means the user wants that turn, not the path's.
    if (isTurned && object.keys.length > 1) {
      return { ...placed, isFacingPath: false }
    }

    return placed
  }
}

/** Height of the lowest point of everything selected, after a change. */
function lowestSelected(change: (object: SceneObject) => SceneObject): number {
  const ids = selectedIds()

  const lows = useSceneStore
    .getState()
    .document.objects.filter((object) => {
      return ids.includes(object.id)
    })
    .map((object) => {
      return lowestPoint(object, keyedTransform(change(object), momentHere()))
    })

  return Math.min(...lows)
}

/**
 * The move with nothing selected under the floor. All go up by the same, so the layout stays.
 * What rests on the floor keeps resting on it while it is turned or resized.
 */
function flooredMove(params: PlaceSelectedParams): ObjectTransform {
  const { before, after } = params

  if (!useSceneStore.getState().isAboveFloor) {
    return after
  }

  const low = lowestSelected(placedWith(params))
  const isTurned = !isEqual(before.turnDeg, after.turnDeg) || !isEqual(before.scale, after.scale)
  const isResting = isTurned && Math.abs(lowestSelected(identity)) < RESTING
  const [x, y, z] = after.position

  if (low < 0 || isResting) {
    return { ...after, position: [x, y - low, z] }
  }

  return after
}

/** Places the selected object at the playhead. Others selected with it go along. */
export function transformSelected(transform: ObjectTransform): void {
  const { at } = useSceneStore.getState()
  const lead = selectedObject()

  if (!lead) {
    return
  }

  const before = keyedTransform(lead, momentHere())
  const move = { lead, at, before, after: limitTransform(transform) }

  editObjects(selectedIds(), placedWith({ ...move, after: flooredMove(move) }))
}

/** Selecting anything but a mannequin leaves the pose and face tools. */
export function selectObject(id: string | null): void {
  const { tab } = useSceneStore.getState()

  useSceneStore.setState({ selectedId: id, alsoIds: [], joint: null, isPlaying: false })

  if (isNil(selectedObject()?.body) && (tab === 'pose' || tab === 'face')) {
    useSceneStore.setState({ tab: 'edit', tool: 'translate', track: 'move' })
  }
}

/** Shift-click: adds an object to the selection, or takes it out again. */
export function toggleSelected(id: string): void {
  const { tab } = useSceneStore.getState()
  const ids = selectedIds()
  let next = [...ids, id]

  if (ids.includes(id)) {
    next = ids.filter((other) => {
      return other !== id
    })
  }

  const [first = null, ...others] = next

  selectObject(first)
  useSceneStore.setState({ alsoIds: others })

  // Poses and faces belong to one person.
  if (!isEmpty(others) && (tab === 'pose' || tab === 'face')) {
    useSceneStore.setState({ tab: 'edit', tool: 'translate', track: 'move', view: 'shot' })
  }
}

export function selectAll(): void {
  const { objects } = useSceneStore.getState().document
  const [first, ...others] = objects

  if (first) {
    selectObject(null)

    useSceneStore.setState({
      selectedId: first.id,
      alsoIds: others.map((object) => {
        return object.id
      }),
      tab: 'edit',
      tool: 'translate',
      track: 'move',
    })
  }
}

/** Shows or hides an object without losing it. */
export function toggleHidden(id: string): void {
  editObjects([id], (object) => {
    // Left out when visible, so the scene keeps its hash.
    const isHidden = object.isHidden === true ? undefined : true

    return { ...object, isHidden }
  })
}
