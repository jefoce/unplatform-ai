import { describe, expect, it } from 'vitest'

import { buildExportPlan } from '@/core/editor/export-plan'
import { DEFAULT_EXPORT } from '@/core/editor/export-settings'
import { driftStats, settleSec, syncAction } from '@/core/editor/sync'
import {
  isClipActive,
  projectDurationSec,
  sourceTimeAt,
  timelineTimeAt,
} from '@/core/editor/timeline-math'
import type { EditorClip } from '@/core/editor/types'

import { editorClip as clip, editorProject as project } from './helpers/editor-project'

const PICTURE = {
  hasAudio: false,
  isMono: false,
  size: { width: 1920, height: 1080 },
  matrix: 'auto',
  hasAlpha: false,
}

function planFor(clips: EditorClip[]) {
  const sources = Object.fromEntries(
    clips
      .filter((entry) => {
        return entry.sourceRef !== 'uploads/gone'
      })
      .map((entry) => {
        return [entry.id, { ...PICTURE, path: '/in/file', hasAudio: entry.kind === 'audio' }]
      }),
  )

  const plan = buildExportPlan({
    project: project(clips),
    settings: DEFAULT_EXPORT,
    sources,
    cubes: {},
    grades: {},
    masks: {},
    outPath: '/out.mp4',
    dir: '/tmp/job',
  })

  const graph = plan.args[plan.args.indexOf('-filter_complex') + 1] ?? ''

  return { ...plan, graph }
}

describe('timeline math', () => {
  it('never shows two touching clips at once', () => {
    const first = clip({})
    const second = clip({ id: 'two', startFrame: 48 })

    expect(isClipActive(first, 47)).toBe(true)
    expect(isClipActive(first, 48)).toBe(false)
    expect(isClipActive(second, 48)).toBe(true)
  })

  it('maps timeline time to source time and back', () => {
    const item = clip({ startFrame: 24, sourceInSec: 3 })

    expect(sourceTimeAt({ clip: item, fps: 24, timelineSec: 1.5 })).toBe(3.5)
    expect(timelineTimeAt({ clip: item, fps: 24, sourceSec: 3.5 })).toBe(1.5)
  })

  it('measures an empty project as zero', () => {
    expect(projectDurationSec(project([]))).toBe(0)
  })
})

describe('sync', () => {
  it('leaves a small drift alone and nudges a larger one', () => {
    expect(syncAction({ driftSec: 0.02, rate: 1, canRejoin: true }).rate).toBe(1)
    expect(syncAction({ driftSec: -0.04, rate: 1, canRejoin: true }).rate).toBeGreaterThan(1)
    expect(syncAction({ driftSec: 0.04, rate: 1, canRejoin: true }).rate).toBeLessThan(1)
  })

  it('keeps correcting until the drift is nearly gone', () => {
    expect(syncAction({ driftSec: -0.02, rate: 1.05, canRejoin: true }).rate).toBeGreaterThan(1)
    expect(syncAction({ driftSec: -0.005, rate: 1.05, canRejoin: true }).rate).toBe(1)
  })

  it('rejoins on a large drift, but not while one settles', () => {
    expect(syncAction({ driftSec: -0.3, rate: 1, canRejoin: true }).shouldRejoin).toBe(true)
    expect(syncAction({ driftSec: -0.3, rate: 1, canRejoin: false }).shouldRejoin).toBe(false)
  })

  it('reports signed mean, sizes and settle time', () => {
    expect(driftStats([-0.01, 0.03])).toMatchObject({ count: 2, maxMs: 30 })
    expect(driftStats([-0.01, 0.03]).meanMs).toBeCloseTo(10)

    expect(
      settleSec(
        [
          { sinceStartSec: 0, driftSec: 0.2 },
          { sinceStartSec: 0.5, driftSec: 0.01 },
        ],
        0.042,
      ),
    ).toBe(0.5)
  })
})

describe('export plan', () => {
  it('mixes and limits only when there is more than one sound', () => {
    const plan = planFor([
      clip({}),
      clip({ id: 'pip', trackId: 'V2' }),
      clip({ id: 'music', trackId: 'A1', kind: 'audio', sourceRef: 'uploads/b' }),
    ])

    expect(plan.filters).not.toContain('amix')
    expect(plan.filters).not.toContain('alimiter')
    expect(plan.args.at(-1)).toBe('/out.mp4')
  })

  it('names the extra filters that mixing, volume and fades need', () => {
    const audio = { trackId: 'A1', kind: 'audio', sourceRef: 'uploads/b', hasAudio: true } as const

    const plan = planFor([
      clip({ fadeInFrames: 12, hasAudio: true }),
      clip({ id: 'a', ...audio, volume: 0.5 }),
      clip({ id: 'b', ...audio, startFrame: 48, fadeOutFrames: 12 }),
    ])

    expect(plan.filters).toEqual(
      expect.arrayContaining(['afade', 'amix', 'lutyuv', 'sendcmd', 'volume']),
    )
  })

  it('never passes -ss 0, which drops the first AAC frame', () => {
    expect(planFor([clip({})]).args).not.toContain('-ss')
  })

  it('seeks one second early and trims the rest in the graph', () => {
    const plan = planFor([clip({ sourceInSec: 5 })])

    expect(plan.args[plan.args.indexOf('-ss') + 1]).toBe('4')
    expect(plan.graph).toContain('trim=start=1')
  })

  it('caps decoder threads on every input to bound memory', () => {
    const { args } = planFor([clip({}), clip({ id: 'two', startFrame: 48 })])

    const capped = args.filter((arg, index) => {
      return arg === '-threads' && args[index + 1] === '2'
    })

    expect(capped).toHaveLength(2)
  })

  it('paints lower tracks first', () => {
    const { graph } = planFor([clip({ id: 'top', trackId: 'V2' }), clip({ id: 'bottom' })])

    expect(graph.indexOf('[base][v0]overlay')).toBeGreaterThan(-1)
    expect(graph.indexOf('[s0][v1]overlay')).toBeGreaterThan(-1)
  })

  it('fails on a clip without a source', () => {
    expect(() => {
      planFor([clip({ sourceRef: 'uploads/gone' })])
    }).toThrow('Missing source')
  })
})
