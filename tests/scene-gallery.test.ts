import { describe, expect, it } from 'vitest'

import type { SceneItem } from '../src/core/api/scenes'
import { type ClipAspect, ClipFormatSchema, clipFrames, START_FORMAT } from '../src/core/scene/clip'
import { SCENE_TEMPLATES } from '../src/core/scene/scene-templates'
import { startSession } from '../src/features/scene/scene-session'
import { useSceneStore } from '../src/features/scene/scene-store'
import { tileRects } from '../src/features/workspace/scene-tile-rects'
import { countSceneFilters, filterScenes } from '../src/features/workspace/scene-view-store'

const [STUDIO, STREET] = SCENE_TEMPLATES

function record(id: string, change: Partial<SceneItem>, aspect: ClipAspect = '16:9'): SceneItem {
  return {
    id,
    title: id,
    favorite: false,
    createdAt: '',
    updatedAt: '',
    output: 'grey',
    renders: [],
    currentUploadId: null,
    document: {
      look: 'clay',
      light: 'day',
      format: { ...START_FORMAT, aspect },
      framing: { target: [0, 1, 0], distance: 4, azimuthDeg: 0, elevationDeg: 0, fovDeg: 34 },
      move: { kind: 'static', amount: 0, ease: 'linear', shake: 0 },
      objects: [],
    },
    ...change,
  }
}

describe('3D feed', () => {
  const scenes = [
    record('Park walk', { favorite: true }),
    record('Face', {}, '9:16'),
    record('Car', {}),
  ]

  it('filters by name, heart and kind together', () => {
    expect(filterScenes(scenes, {})).toHaveLength(3)
    expect(filterScenes(scenes, { q: ' WALK ' })).toHaveLength(1)
    expect(filterScenes(scenes, { favorite: true, q: 'car' })).toHaveLength(0)
    expect(filterScenes(scenes, { mode: 'still' })).toHaveLength(0)
    expect(countSceneFilters({ q: ' ', mode: 'clip', favorite: true })).toBe(2)
  })

  it('keeps every tile inside the width, in both views', () => {
    for (const view of ['grid', 'masonry'] as const) {
      const rects = tileRects({ scenes, view, zoom: 5, width: 1000 })

      expect(rects).toHaveLength(3)

      for (const rect of rects) {
        expect(rect.left + rect.width).toBeLessThanOrEqual(1000.5)
        expect(rect.height).toBeGreaterThan(0)
      }
    }

    expect(tileRects({ scenes, view: 'grid', zoom: 5, width: 0 })).toEqual([])
  })
})

describe('clip length', () => {
  it('takes any whole second a video reference can have, old lengths included', () => {
    const isValid = (seconds: number): boolean => {
      return ClipFormatSchema.safeParse({ ...START_FORMAT, seconds }).success
    }

    expect([2, 3, 5, 7, 8, 10, 15].every(isValid)).toBe(true)
    expect([1, 5.5, 16].some(isValid)).toBe(false)
    expect(clipFrames({ ...START_FORMAT, seconds: 15 })).toBe(360)
  })
})

describe('new scene from the bar', () => {
  it('opens with the chosen shape, length and starter scene', async () => {
    const format = { seconds: 8, aspect: '9:16', mode: 'clip' } as const
    const setup = { format, templateId: STREET?.id ?? '' }

    await startSession({ purpose: 'library', source: { kind: 'new', mode: 'clip', setup } })

    const { document } = useSceneStore.getState()

    expect(document.format).toEqual(format)
    expect(document.objects).toEqual(STREET?.objects)
  })

  it('has no motion in one shot', async () => {
    const setup = { format: START_FORMAT, templateId: 'unknown' }

    await startSession({ purpose: 'image', source: { kind: 'new', mode: 'still', setup } })

    const { document } = useSceneStore.getState()

    expect(document.format.mode).toBe('still')
    expect(document.move.amount).toBe(0)
    expect(document.objects).toHaveLength(STUDIO?.objects.length ?? 0)
  })
})
