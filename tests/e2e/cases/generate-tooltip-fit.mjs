import { assertTooltipAboveButton, gotoTab, openApp } from '../lib/dom.mjs'

const WAIT_MS = 30_000
const IMAGE_BUTTON = '[data-image-prompt-bar] [data-landmark="generate-action"] button'
const VIDEO_BUTTON = '[data-generate-footer] [data-landmark="generate-action"] button'

/**
 * The Generate tooltip opens above the actual button, centred on it and
 * stays inside the viewport, including the bar pinned to the window bottom.
 */
async function generateTooltipFitCase(context) {
  const { driver, width, height } = context

  await openApp(context)
  await gotoTab(driver, 'Image')
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(IMAGE_BUTTON)})`,
    WAIT_MS,
    'the Image Generate button',
  )
  const imageFit = await assertTooltipAboveButton({
    driver,
    selector: IMAGE_BUTTON,
    label: `Image Generate ${String(width)}x${String(height)}`,
  })
  console.log(
    `# generate tooltip ${String(width)}x${String(height)} image ${JSON.stringify(imageFit)} ${await driver.captureScreenshot(`generate-tooltip-${String(width)}`)}`,
  )

  await gotoTab(driver, 'Video')
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(VIDEO_BUTTON)})`,
    WAIT_MS,
    'the Video Generate button',
  )
  const videoFit = await assertTooltipAboveButton({
    driver,
    selector: VIDEO_BUTTON,
    label: `Video Generate ${String(width)}x${String(height)}`,
  })
  console.log(
    `# generate tooltip ${String(width)}x${String(height)} video ${JSON.stringify(videoFit)} ${await driver.captureScreenshot(`generate-tooltip-video-${String(width)}`)}`,
  )
}

export const widths = [1440, 2560]

export const generateTooltipFitCases = [
  {
    name: 'generate/tooltip-fit',
    run: generateTooltipFitCase,
  },
]
