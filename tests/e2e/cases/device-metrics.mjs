const DPR_WAIT_MS = 10_000

async function deviceMetricsResetCase(context) {
  const { driver, width, height } = context

  await driver.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 2,
    mobile: false,
  })
  await driver.waitFor(`window.devicePixelRatio === 2`, DPR_WAIT_MS, 'the DPR 2 override')

  await context.reset()

  await driver.waitFor(
    `window.devicePixelRatio === 1`,
    DPR_WAIT_MS,
    'the DPR 1 viewport after a page reset',
  )

  console.log(`device metrics ${String(width)}: reset returned the viewport to DPR 1`)
}

export const widths = [1440]

export const globs = ['tests/e2e/run.mjs', 'tests/e2e/cases/history-shots.mjs']

export const deviceMetricsCases = [
  {
    name: 'device-metrics/reset',
    run: deviceMetricsResetCase,
    needsSeed: false,
  },
]
