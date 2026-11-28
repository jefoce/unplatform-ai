import { gotoTab, openApp } from '../lib/dom.mjs'
import { seedVideo } from '../lib/server.mjs'

async function jobsButtonAndPopover(context) {
  const { driver, server } = context

  await seedVideo(server, `e2e jobs ${String(Date.now())}`, { resolution: '480p' })
  await openApp(context)
  await driver.waitFor(`window.__e2e.exists('[data-jobs-trigger]')`, 15_000, 'the jobs button')

  await gotoTab(driver, 'Image')

  if (!(await driver.evaluate(`window.__e2e.exists('[data-jobs-trigger]')`))) {
    throw new Error('The image tab has no jobs button')
  }

  await gotoTab(driver, 'Video')

  const hasRing = await driver.evaluate(`(() => {
    const trigger = document.querySelector('[data-jobs-trigger]')
    return trigger !== null && trigger.querySelector('svg') !== null
  })()`)

  if (!hasRing) {
    throw new Error('The jobs button has no ring')
  }

  await driver.evaluate(`document.querySelector('[data-jobs-trigger]').click()`)
  await driver.waitFor(`window.__e2e.exists('[data-jobs-popover]')`, 10_000, 'the jobs popover')

  const groups = await driver.evaluate(`(() => {
    return [...document.querySelectorAll('[data-jobs-group]')].map((node) => {
      return node.getAttribute('data-jobs-group')
    })
  })()`)

  if (groups.includes('finished')) {
    throw new Error(`Finished job group is still shown: ${groups.join(',')}`)
  }

  console.log(`# screenshot ${await driver.captureScreenshot('jobs-button-and-popover')}`)
}

export const widths = [1440, 2560]

export const globs = ['src/features/history/list/**', 'src/ui/ProgressRing.tsx']

export const jobsCases = [
  {
    name: 'jobs/button-and-popover',
    run: jobsButtonAndPopover,
  },
]
