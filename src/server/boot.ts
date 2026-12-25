import 'server-only'

import { isNil } from 'lodash-es'

import { registerModelCatalogSecretsListener } from './catalog/model-catalog'
import { isMockMode } from './config/mock-mode'
import { repairEditSummaries } from './edits/record-summary'
import { flushCleanupQueue } from './fs/cleanup-queue'
import { migrateDownloadsDir } from './fs/migrate-downloads'
import { type KeptEdits, sweepInterruptedTemps } from './fs/temp-sweep'
import { registerEndpointHealthListener } from './health/endpoint-health'
import { probeEnabledEndpoints } from './health/endpoint-probe'
import { acquireInstanceLock } from './instance-lock'
import { reconcileImages } from './jobs/image-reconcile'
import { runImageSubmit } from './jobs/image-run'
import { configureImageSubmitQueue } from './jobs/image-submit-queue'
import { onJobSent } from './jobs/job-events'
import { startPoller } from './jobs/poller'
import { runSubmit } from './jobs/run-submit'
import { configureSubmitQueue } from './jobs/submit-queue'
import { configureToolQueue } from './jobs/tool-queue'
import type { ToolOutcome } from './jobs/tool-queue-types'
import { resumeTools } from './jobs/tool-reconcile'
import { sweepStaleToolRecords } from './jobs/tool-retention'
import { runLocalTool } from './jobs/tool-run-local'
import { runRemoteTool } from './jobs/tool-run-remote'
import { installLogTimestamps } from './log-timestamps'
import { assertFfmpeg } from './media/ffmpeg'
import { ffmpegCapabilities } from './media/ffmpeg-capabilities'
import { startMlx } from './mlx/service'
import { sweepModels } from './models/sweep'
import { startParentWatch } from './parent-watch'
import { STORAGE_ROOT } from './paths'
import { registerCustomImageShutdown } from './providers/custom/image-jobs'
import { createMockImageProvider } from './providers/mock/images'
import { registerAccountSecretsListener } from './providers/openrouter/account'
import { createOpenRouterImageProvider } from './providers/openrouter/images'
import { registerImageModelsSecretsListener } from './providers/openrouter/images-models'
import {
  registerOpenRouterPricing,
  registerPricingSecretsListener,
} from './providers/openrouter/pricing'
import { registerVideoModelsSecretsListener } from './providers/openrouter/video-models'
import { registerImageProvider } from './providers/registry'
import { loadTool } from './repos/tools'
import { secretsReady } from './secrets'
import { browserSessionUrl } from './session'
import { registerShutdownSignals } from './shutdown'
import { repairLinkedUploads } from './sound-mix/linked-uploads'
import { registerObjectStoreSecretsListener } from './storage/registry'
import { sweepCleanUpTemps } from './tools/clean-up/temp'
import { registerSegmentTool } from './tools/segment/segmenter'
import { registerUnhandledRejectionHandler } from './unhandled-rejection'

async function runTool(id: string, signal: AbortSignal): Promise<ToolOutcome> {
  const record = await loadTool(id)

  if (isNil(record)) {
    return 'done'
  }

  if (record.engine === 'builtin') {
    return runLocalTool(id, signal)
  }

  return runRemoteTool(id, signal)
}

async function moveDownloads(): Promise<void> {
  try {
    const result = await migrateDownloadsDir()

    if (result.status !== 'none') {
      console.log('[unplatform-ai] moved downloads to videos', result.status)
    }
  } catch (error) {
    console.error('[unplatform-ai] downloads move failed', error)
  }
}

async function repairSummaries(): Promise<void> {
  try {
    const repaired = await repairEditSummaries()

    if (repaired > 0) {
      console.log('[unplatform-ai] repaired edit summaries', repaired)
    }
  } catch (error) {
    console.error('[unplatform-ai] edit summary repair failed', error)
  }
}

/** Before the sweep, which removes files that no version uses any more. Returns what it must keep. */
async function repairLinks(): Promise<KeptEdits> {
  try {
    return await repairLinkedUploads()
  } catch (error) {
    console.error('[unplatform-ai] link repair failed', error)

    return 'all'
  }
}

/**
 * Prints the browser session URL as its own block.
 * Desktop mode prints nothing.
 */
export function logBrowserSession(): void {
  const sessionUrl = browserSessionUrl()

  if (isNil(sessionUrl)) {
    return
  }

  console.log('')
  console.log(`[unplatform-ai] open ${sessionUrl}`)
  console.log('')
}

/** Composition root: wires every server dependency in one place. */
export async function bootServer(): Promise<void> {
  installLogTimestamps()
  registerUnhandledRejectionHandler()
  await acquireInstanceLock()
  await moveDownloads()
  await repairSummaries()
  const keptEdits = await repairLinks()

  registerShutdownSignals()

  logBrowserSession()

  // Never block readiness on the keychain. Routes and the poller await secretsReady().
  void secretsReady()

  // The listener set only serves later reloads, so registering after the first load is fine.
  registerOpenRouterPricing()
  registerPricingSecretsListener()
  registerAccountSecretsListener()
  registerVideoModelsSecretsListener()
  registerImageModelsSecretsListener()
  registerModelCatalogSecretsListener()
  registerObjectStoreSecretsListener()
  registerEndpointHealthListener()
  void secretsReady().then(probeEnabledEndpoints)
  registerCustomImageShutdown()

  registerImageProvider('openrouter', () => {
    if (isMockMode()) {
      return createMockImageProvider()
    }

    return createOpenRouterImageProvider()
  })

  configureImageSubmitQueue({ run: runImageSubmit })
  configureSubmitQueue({ run: runSubmit })
  configureToolQueue(runTool)
  registerSegmentTool()
  onJobSent(startPoller)

  await sweepInterruptedTemps(keptEdits)
  await sweepStaleToolRecords()
  await sweepCleanUpTemps()
  await sweepModels()
  await flushCleanupQueue()
  startPoller()
  startParentWatch()
  await reconcileImages()

  // An optional engine must never keep the app from starting.
  await startMlx().catch((error) => {
    console.error('[mlx] start failed', error)
  })

  // Tool runs can take minutes, so schedule the resume and return.
  void resumeTools().catch((error) => {
    console.error('[unplatform-ai] tool resume failed', error)
  })

  const ffmpeg = assertFfmpeg()

  console.log('[unplatform-ai] storage', STORAGE_ROOT, 'ffmpeg', ffmpeg.path, ffmpeg.exists)

  void ffmpegCapabilities().then((capabilities) => {
    if (capabilities.isReady) {
      return
    }

    console.error('[unplatform-ai] ffmpeg missing', capabilities.missing.join(', '))
  })
}
