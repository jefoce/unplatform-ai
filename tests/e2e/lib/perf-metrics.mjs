import { perfThrottleRate, summarizeFrames } from './perf-vsync.mjs'

const rows = []

/**
 * Adds one perf sample to the run table.
 */
function recordPerfMetric(row) {
  rows.push(row)
}

/**
 * Adds a frame sample to the run table.
 */
export function recordFrameSample(params) {
  const { name, sample, frameParams, mainThread = null, overlayCommits = 0, isPass } = params
  const stats = summarizeFrames(frameParams.frames, frameParams.vsync)

  recordPerfMetric({
    name,
    sample,
    dropGate: process.env.CI ? 'report' : 'block',
    throttle: String(perfThrottleRate()),
    vsync: stats.vsync,
    p95: stats.p95,
    dropped: stats.dropped,
    count: stats.count,
    longTasks: frameParams.longTasks.length,
    mainThreadP95: mainThread === null ? 'n/a' : mainThread.p95,
    overlayCommits,
    isPass,
  })
}

/**
 * Markdown table for GITHUB_STEP_SUMMARY. Empty without samples.
 */
export function renderPerfSummary() {
  if (rows.length === 0) {
    return ''
  }

  const header =
    '| case | sample | throttle | drop gate | vsync ms | p95 frame ms | dropped | long tasks | main-thread p95 ms | overlay commits | verdict |'
  const divider = '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |'
  const lines = rows.map((row) => {
    const verdict = row.isPass ? 'pass' : 'fail'

    return `| ${row.name} | ${row.sample} | ${String(row.throttle)} | ${row.dropGate} | ${String(row.vsync)} | ${String(row.p95)} | ${String(row.dropped)}/${String(row.count)} | ${String(row.longTasks)} | ${String(row.mainThreadP95)} | ${String(row.overlayCommits)} | ${verdict} |`
  })

  return [header, divider, ...lines].join('\n')
}
