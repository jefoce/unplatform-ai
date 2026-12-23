import { runToolOptionMatrixCase } from '../lib/tool-option-matrix.mjs'

export const widths = [1440, 2560]

export const globs = ['src/features/tools/**', 'src/features/generator/**']

export const toolOptionMatrixCases = [
  {
    name: 'tools/option-matrix/smooth-motion',
    run: (context) => {
      return runToolOptionMatrixCase(context, 'smooth_motion')
    },
  },
]
