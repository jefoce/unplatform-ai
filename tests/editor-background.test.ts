import { describe, expect, it } from 'vitest'

import { projectProblem } from '@/core/editor/project-problem'
import { pictureId, renderedProject } from '@/core/editor/rendered-project'
import { clipsInOrder } from '@/core/editor/timeline-math'
import { EditorProjectSchema } from '@/core/editor/types'
import { hasGradeEffects, NEUTRAL_GRADE } from '@/core/grade/grade'
import { bakedTable, cubeText } from '@/core/grade/grade-cube'
import { gradePoint } from '@/server/tools/grade/engine/point.mjs'
import { NEUTRAL_GRADE as NEUTRAL_SETTINGS } from '@/server/tools/grade/engine/settings.mjs'
import { buildTable } from '@/server/tools/grade/engine/table.mjs'

import { editorClip as clip, editorProject as project } from './helpers/editor-project'

const TALL = { width: 1080, height: 1920 }

describe('a blurred background', () => {
  it('fills the canvas with the content, whatever place the clip has', () => {
    const small = clip({
      sourceSize: TALL,
      box: { x: 0.6, y: 0.6, width: 0.3, height: 0.3 },
      motion: [{ frame: 0, x: 0.1, y: 0, zoom: 2, turn: 10 }],
      hasAudio: true,
    })

    const entry = { ...project([small]), backgroundKind: 'blur' as const, backgroundLight: 40 }
    const [back, front] = clipsInOrder(renderedProject(entry))

    expect(back).toMatchObject({
      box: { x: 0, y: 0, width: 1, height: 1 },
      fit: 'fill',
      opacity: 40,
      motion: [],
      hasAudio: false,
      sourceRef: small.sourceRef,
    })

    expect(pictureId(back?.id ?? '')).toBe('one')
    expect(front?.id).toBe('one')
  })

  it('shows the lowest track that has content', () => {
    const entry = {
      ...project([
        clip({ id: 'low', sourceSize: TALL }),
        clip({ id: 'high', trackId: 'V2', sourceSize: TALL }),
      ]),
      backgroundKind: 'blur' as const,
    }

    const ids = clipsInOrder(renderedProject(entry)).map((entry) => {
      return entry.id
    })

    expect(ids).toEqual(['back:high', 'back:low', 'low', 'high'])
  })

  it('costs nothing with a color or behind a clip that covers everything', () => {
    const covered = { ...project([clip({})]), backgroundKind: 'blur' as const }

    expect(renderedProject(covered).clips).toHaveLength(1)
    expect(renderedProject(project([clip({ sourceSize: TALL })])).clips).toHaveLength(1)
  })

  it('opens a project that still has bars around single clips', () => {
    const old = {
      ...project([]),
      clips: [
        {
          ...clip({}),
          fit: 'blur',
          barBlur: 50,
          lines: [
            { setting: 'barBlur', points: [{ frame: 0, value: 1 }] },
            { setting: 'opacity', points: [{ frame: 0, value: 50 }] },
          ],
        },
      ],
    }

    const parsed = EditorProjectSchema.parse(old)

    expect(parsed.clips[0]).toMatchObject({ fit: 'fit', lines: [{ setting: 'opacity' }] })
    expect(projectProblem(parsed)).toBeNull()
  })
})

describe('a graded clip', () => {
  it('keeps its effects apart from the ones of the timeline', () => {
    const grade = { ...NEUTRAL_GRADE, grain: 40, vignette: 20 }
    const [entry] = renderedProject(project([clip({ grade })])).clips

    expect(entry).toMatchObject({ grade, effects: [] })
  })

  it('leaves film and lens effects out of the blurred copy behind it', () => {
    const grade = { ...NEUTRAL_GRADE, warmth: 30, grain: 40, distortion: 50 }
    const half = { x: 0, y: 0, width: 0.5, height: 0.5 }
    const entry = { ...project([clip({ grade, box: half })]), backgroundKind: 'blur' as const }
    const [back] = renderedProject(entry).clips

    expect(back?.grade?.warmth).toBe(30)
    expect(hasGradeEffects(back?.grade ?? grade)).toBe(false)
  })

  it('uses the colors of the Grade tool, mixed by the strength', () => {
    const settings = { ...NEUTRAL_SETTINGS, contrast: 30, warmth: 20 }
    const cell = 3 * (16 + 33 * 8 + 33 * 33 * 24)
    const plain = [16 / 32, 8 / 32, 24 / 32]
    const full = bakedTable(buildTable(settings), 100)
    const half = bakedTable(buildTable(settings), 50)
    const wanted = gradePoint([0.5, 0.25, 0.75], settings)

    for (const channel of [0, 1, 2]) {
      const graded = wanted[channel] ?? 0

      expect(full[cell + channel]).toBeCloseTo(graded, 4)
      expect(half[cell + channel]).toBeCloseTo(((plain[channel] ?? 0) + graded) / 2, 4)
    }

    expect(cubeText(full).split('\n').slice(0, 2)[0]).toBe('LUT_3D_SIZE 33')
    expect(cubeText(full).trimEnd().split('\n')).toHaveLength(33 ** 3 + 1)
  })
})
