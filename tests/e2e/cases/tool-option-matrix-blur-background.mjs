import { runToolOptionMatrixCase } from '../lib/tool-option-matrix.mjs'

export const widths = [1440, 2560]

export const globs = ['src/features/tools/**', 'src/features/generator/**']

export const toolOptionMatrixCases = [
  {
    name: 'tools/option-matrix/blur-background',
    run: (context) => {
      return runToolOptionMatrixCase(context, 'blur_background')
    },
  },
]
