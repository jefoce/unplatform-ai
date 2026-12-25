import { describe, expect, it } from 'vitest'

import { type ClipMask, maskPixels, newMask } from '@/core/editor/clip-mask'
import { buildExportPlan, type ExportSource } from '@/core/editor/export-plan'
import { DEFAULT_EXPORT } from '@/core/editor/export-settings'
import { previewPieces } from '@/core/editor/preview-pieces'
import { renderedProject } from '@/core/editor/rendered-project'

import { editorClip as clip, editorProject as project } from './helpers/editor-project'

const PICTURE = { width: 160, height: 90 }

function shown(mask: ClipMask) {
  const pixels = maskPixels(mask, PICTURE)

  return (x: number, y: number): number => {
    return pixels[y * PICTURE.width + x] ?? -1
  }
}

describe('a mask', () => {
  it('keeps what is inside of its shape', () => {
    const box = shown(newMask('rectangle', PICTURE))
    const circle = shown(newMask('ellipse', PICTURE))

    expect([box(80, 45), box(36, 20), box(20, 45), box(80, 5)]).toEqual([255, 255, 0, 0])
    // A new circle is round on a wide picture: 27 pixels to every side.
    expect([circle(80, 45), circle(104, 45), circle(110, 45)]).toEqual([255, 255, 0])
    expect([circle(80, 69), circle(80, 75), circle(100, 65)]).toEqual([255, 0, 0])
  })

  it('splits the picture, also at an angle', () => {
    const split = shown(newMask('split', PICTURE))
    const turned = shown({ ...newMask('split', PICTURE), turn: 90 })

    expect([split(5, 10), split(150, 80)]).toEqual([255, 0])
    expect([turned(150, 10), turned(5, 10)]).toEqual([255, 0])
  })

  it('has round corners, a soft edge and an inside out', () => {
    const base = newMask('rectangle', PICTURE)

    expect(shown({ ...base, round: 100 })(33, 19)).toBe(0)
    expect(shown(base)(33, 19)).toBe(255)
    expect(shown({ ...base, isInverted: true })(80, 45)).toBe(0)

    const soft = shown({ ...base, feather: 50 })(80, 18)

    expect(soft).toBeGreaterThan(90)
    expect(soft).toBeLessThan(165)
  })
})

function source(hasAlpha: boolean): ExportSource {
  return {
    path: '/a.mp4',
    hasAudio: false,
    isMono: false,
    size: { width: 1920, height: 1080 },
    matrix: 'bt709',
    hasAlpha,
  }
}

function graphOf(hasAlpha: boolean): string[] {
  return buildExportPlan({
    project: project([clip({ id: 'a' }), clip({ id: 'b', startFrame: 48 })]),
    settings: DEFAULT_EXPORT,
    sources: { a: source(false), b: source(hasAlpha) },
    cubes: {},
    grades: {},
    masks: { b: '/mask.png' },
    outPath: '/out.mp4',
    dir: '/tmp',
  }).args
}

describe('the export of a mask', () => {
  it('reads its picture after the clips and cuts only its own clip', () => {
    const args = graphOf(false)

    const inputs = args.flatMap((arg, index) => {
      return arg === '-i' ? [args[index + 1]] : []
    })

    const graph = args[args.indexOf('-filter_complex') + 1] ?? ''

    expect(inputs).toEqual(['/a.mp4', '/a.mp4', '/mask.png'])
    expect(graph.match(/alphamerge/g)).toHaveLength(1)
    expect(graph).toContain('[2:v:0]scale=1920:1080,format=gray')
    expect(graph).toContain('[za1][zb1]alphamerge')
  })

  it('keeps what a picture already shows through', () => {
    const graph = graphOf(true).join(' ')

    expect(graph).toContain('[zd1][zb1]blend=all_mode=multiply[ze1]')
  })
})

it('is part of the finished preview and shows the blurred background', () => {
  const plain = { ...project([clip({})]), backgroundKind: 'blur' as const }
  const mask = newMask('ellipse', PICTURE)
  const cut = { ...project([clip({ mask })]), backgroundKind: 'blur' as const }

  expect(previewPieces(cut, 'performance')[0]?.key).not.toBe(
    previewPieces(plain, 'performance')[0]?.key,
  )

  expect(renderedProject(plain).clips).toHaveLength(1)
  expect(renderedProject(cut).clips[0]).toMatchObject({ id: 'back:one', mask: null })
})
