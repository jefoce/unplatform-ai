import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { Vec3 } from '../src/core/scene/camera-moves'
import { placeObject, steadyTurn } from '../src/core/scene/object-edits'
import { objectTitle } from '../src/core/scene/object-title'
import { SceneDocumentSchema } from '../src/core/scene/scene-document'
import { originTransform, type SceneObject } from '../src/core/scene/scene-object'
import { pictureText, SCENE_LOOK_VERSION } from '../src/core/scene/scene-settings'
import { addItem } from '../src/features/scene/scene-actions'
import {
  holdStep,
  redoScene,
  resetSteps,
  undoScene,
  useSceneStore,
} from '../src/features/scene/scene-store'
import {
  deleteSelected,
  dragSelected,
  duplicateSelected,
  selectAll,
  selectObject,
  toggleHidden,
  toggleSelected,
  transformSelected,
} from '../src/features/scene/selection-actions'

const toastError = vi.hoisted(() => {
  return vi.fn()
})

vi.mock('sonner', () => {
  return { toast: { error: toastError, success: vi.fn(), warning: vi.fn() } }
})

function objects(): SceneObject[] {
  return useSceneStore.getState().document.objects
}

function place(index: number): Vec3 {
  return objects()[index]?.keys[0]?.position ?? [NaN, NaN, NaN]
}

function idOf(index: number): string {
  return objects()[index]?.id ?? ''
}

function isSavable(): boolean {
  return SceneDocumentSchema.safeParse(useSceneStore.getState().document).success
}

function withFullTrack(object: SceneObject): SceneObject {
  const keys = Array.from({ length: 50 }, (_, index) => {
    return { at: index / 60, ...originTransform([index, 0, 0]) }
  })

  return { ...object, keys }
}

beforeEach(() => {
  const { document } = useSceneStore.getInitialState()

  toastError.mockClear()
  resetSteps()

  useSceneStore.setState({ ...useSceneStore.getInitialState(), document }, true)
  addItem('box', [0, 0, 0])
  addItem('car', [3, 0, 0])
})

describe('turning by hand', () => {
  it('reads a flipped angle as the plain one', () => {
    expect(steadyTurn([180, 60, 180], [0, 115, 0])).toEqual([0, 120, 0])
    expect(steadyTurn([-180, 89, -180], [0, 90, 0])).toEqual([0, 91, 0])
    expect(steadyTurn([0, -170, 0], [0, 175, 0])).toEqual([0, 190, 0])
    expect(steadyTurn([30, 20, 10], [28, 19, 9])).toEqual([30, 20, 10])
  })

  it('counts on over a full turn with the rings, and keeps typed numbers', () => {
    selectObject(idOf(0))
    transformSelected({ ...originTransform([0, 0, 0]), turnDeg: [0, 350, 0] })
    dragSelected({ ...originTransform([0, 0, 0]), turnDeg: [0, 5, 0] })
    expect(objects()[0]?.keys[0]?.turnDeg[1]).toBe(365)

    transformSelected({ ...originTransform([0, 0, 0]), turnDeg: [0, 720, 0] })
    expect(objects()[0]?.keys[0]?.turnDeg[1]).toBe(720)
  })
})

describe('several objects', () => {
  it('move, turn and grow together as one undo step', () => {
    selectAll()
    resetSteps()

    const [x] = place(1)

    transformSelected(originTransform([2, 1, 0]))
    expect(place(0)).toEqual([2, 1, 0])
    expect(place(1)[0]).toBeCloseTo(x + 2)
    expect(place(1)[1]).toBeCloseTo(1)

    undoScene()
    expect(place(0)).toEqual([0, 0, 0])
    expect(place(1)[0]).toBeCloseTo(x)

    transformSelected({ ...originTransform([0, 0, 0]), turnDeg: [0, 90, 0] })
    expect(place(1)[0]).toBeCloseTo(0)
    expect(place(1)[2]).toBeCloseTo(-x)
  })

  it('are added and taken out with shift, copied and deleted together', () => {
    selectObject(idOf(0))
    toggleSelected(idOf(1))
    expect(useSceneStore.getState().alsoIds).toHaveLength(1)

    duplicateSelected()
    expect(objects()).toHaveLength(4)
    expect(place(3)[0] - place(2)[0]).toBeCloseTo(place(1)[0] - place(0)[0])

    deleteSelected()
    expect(objects()).toHaveLength(2)

    selectObject(idOf(0))
    toggleSelected(idOf(0))
    expect(useSceneStore.getState().selectedId).toBeNull()
  })
})

describe('undo', () => {
  it('takes back a slow drag in one step', () => {
    vi.useFakeTimers()
    selectObject(idOf(0))
    holdStep(true)

    for (const x of [1, 2, 3]) {
      transformSelected(originTransform([x, 0, 0]))
      vi.advanceTimersByTime(2000)
    }

    holdStep(false)
    vi.useRealTimers()
    undoScene()
    expect(place(0)).toEqual([0, 0, 0])
  })

  it('never leaves something selected that is gone', () => {
    const added = idOf(1)

    expect(useSceneStore.getState().selectedId).toBe(added)
    undoScene()
    expect(useSceneStore.getState().selectedId).toBeNull()
    redoScene()
    expect(objects()).toHaveLength(2)
  })
})

describe('limits', () => {
  it('keeps every edit inside what can be saved', () => {
    selectObject(idOf(0))

    transformSelected({
      position: [9999, -9999, 0],
      turnDeg: [0, 5000, 0],
      scale: [0, 1000, 1],
    })

    duplicateSelected()
    expect(isSavable()).toBe(true)
  })

  it('refuses key 51 with a message instead of failing at the save', () => {
    const id = idOf(0)

    const { document } = useSceneStore.getState()

    useSceneStore.setState({
      document: { ...document, objects: document.objects.map(withFullTrack) },
      at: 0.95,
    })

    selectObject(id)
    transformSelected(originTransform([1, 0, 0]))

    expect(objects()[0]?.keys).toHaveLength(50)
    expect(toastError).toHaveBeenCalledOnce()
    expect(isSavable()).toBe(true)
  })
})

describe('names and hiding', () => {
  it('numbers things of the same kind until they get a name', () => {
    duplicateSelected()

    const [box, first, second] = objects() as [SceneObject, SceneObject, SceneObject]

    expect(objectTitle(objects(), box)).toBe('Box')
    expect(objectTitle(objects(), first)).toBe('Car 1')
    expect(objectTitle(objects(), second)).toBe('Car 2')
    expect(objectTitle(objects(), { ...first, name: 'Taxi' })).toBe('Taxi')
    expect(objectTitle(objects(), { ...box, name: '  ' })).toBe('Box')
  })

  it('renders again for a hidden object but not for a new name', () => {
    const text = (): string => {
      const { document, output } = useSceneStore.getState()

      return pictureText({
        look: SCENE_LOOK_VERSION,
        document,
        output,
        shot: { kind: 'clip' },
      })
    }

    const before = text()

    toggleHidden(idOf(0))
    expect(text()).not.toBe(before)
    toggleHidden(idOf(0))
    expect(text()).toBe(before)

    useSceneStore.setState((state) => {
      return {
        document: {
          ...state.document,
          objects: state.document.objects.map((object) => {
            return { ...object, name: 'Taxi' }
          }),
        },
      }
    })

    expect(text()).toBe(before)
  })

  it('stays where it is when nothing changes', () => {
    const [object] = objects() as [SceneObject]
    const transform = originTransform([0, 0, 0])

    expect(placeObject({ object, at: 0, transform }).keys).toEqual(object.keys)
  })
})
