import { MASK_NATURAL_MEDIAN_MS } from '../perf-limits.mjs'

async function perfMaskNaturalCase(context) {
  const result = await context.server.api('/api/dev/mask-composite-bench', { method: 'POST' })
  const { runs, median, report } = result

  console.log(
    `mask natural 2K runs ${runs
      .map((value) => {
        return value.toFixed(1)
      })
      .join(', ')} ms median ${median.toFixed(1)} ms`,
  )

  if (report === null || report.blending !== 'natural' || report.blend !== 'poisson') {
    throw new Error(`Unexpected mask composite report: ${JSON.stringify(report)}`)
  }

  if (median > MASK_NATURAL_MEDIAN_MS) {
    throw new Error(
      `2K Natural mask composite median ${median.toFixed(1)} ms exceeds ${String(MASK_NATURAL_MEDIAN_MS)} ms`,
    )
  }
}

export const widths = [1440]

export const perfMaskNaturalCases = [
  {
    name: 'perf/mask-natural-2k',
    run: perfMaskNaturalCase,
    serverEnv: { OPENROUTER_MOCK: '1' },
  },
]
