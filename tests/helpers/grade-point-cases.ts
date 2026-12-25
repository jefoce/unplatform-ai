import type { GradeSettings } from '../../src/server/tools/grade/engine/settings.mjs'

export type Rgb = [number, number, number]

interface PointCase {
  name: string
  settings: Partial<GradeSettings>
  input: Rgb
  output: Rgb
}

const MATCH_STATS = {
  sourceMean: [0.5, 0, 0],
  sourceSpread: [0.2, 0.05, 0.05],
  referenceMean: [0.6, 0.02, 0.04],
  referenceSpread: [0.1, 0.05, 0.05],
}

// The colour definition of 0.7.0. A change here changes every saved grade.
export const GRADE_POINT_CASES: PointCase[] = [
  { name: 'neutral', settings: {}, input: [200, 120, 60], output: [200, 120, 60] },
  {
    name: 'exposure +1',
    settings: { exposure: 1 },
    input: [100, 100, 100],
    output: [138.18, 138.18, 138.18],
  },
  {
    name: 'exposure -1',
    settings: { exposure: -1 },
    input: [200, 120, 60],
    output: [146.31, 86.38, 41.43],
  },
  {
    name: 'contrast +50',
    settings: { contrast: 50 },
    input: [200, 120, 60],
    output: [211.16, 126.99, 63.86],
  },
  {
    name: 'highlights -100',
    settings: { highlights: -100 },
    input: [220, 220, 220],
    output: [199.16, 199.16, 199.16],
  },
  {
    name: 'shadows +100',
    settings: { shadows: 100 },
    input: [40, 40, 40],
    output: [62.75, 62.75, 62.75],
  },
  {
    name: 'warmth +100',
    settings: { warmth: 100 },
    input: [128, 128, 128],
    output: [140.39, 125.54, 112.12],
  },
  {
    name: 'tint +100',
    settings: { tint: 100 },
    input: [128, 128, 128],
    output: [135.33, 124.93, 135.33],
  },
  {
    name: 'saturation -100',
    settings: { saturation: -100 },
    input: [200, 120, 60],
    output: [142.47, 142.47, 142.47],
  },
  {
    name: 'vibrance +100',
    settings: { vibrance: 100 },
    input: [90, 110, 140],
    output: [73.56, 109.48, 163.54],
  },
  {
    name: 'split tone 100',
    settings: { splitAmount: 100 },
    input: [128, 128, 128],
    output: [130.39, 128.78, 115.19],
  },
  { name: 'fade +100', settings: { fade: 100 }, input: [0, 0, 0], output: [30.6, 30.6, 30.6] },
  {
    name: 'match 100',
    settings: { match: 100, matchStats: MATCH_STATS },
    input: [128, 128, 128],
    output: [163.21, 137.76, 115.23],
  },
]
