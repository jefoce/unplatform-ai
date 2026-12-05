import 'server-only'

import { hasDemoFixtures } from '../demo/fixtures'
import { desktopMode } from '../session'

/**
 * Demo runs on the `DEMO_FIXTURES` file.
 * A desktop sidecar never honors it, so the release env stays inert.
 */
export function isDemoMode(): boolean {
  return hasDemoFixtures() && !desktopMode()
}

/**
 * Mock flag shared by the registries without importing an adapter.
 */
export function isMockMode(): boolean {
  return isDemoMode() || process.env.OPENROUTER_MOCK === '1'
}

/**
 * In-process custom endpoint mock, driven by the upai/1 fixtures.
 */
export function isCustomEndpointMockMode(): boolean {
  return isDemoMode() || process.env.CUSTOM_ENDPOINT_MOCK === '1'
}

/**
 * True when the tool engines run without their model packs.
 * The panels skip the model download gate in this mode.
 */
export function isToolModelMockMode(): boolean {
  return (
    isDemoMode() ||
    process.env.UPSCALE_MOCK === '1' ||
    process.env.MATTING_MOCK === '1' ||
    process.env.SEGMENT_MOCK === '1' ||
    process.env.CLEAN_UP_MOCK === '1' ||
    process.env.RESTORE_MOCK === '1' ||
    process.env.BLUR_MOCK === '1' ||
    process.env.SMOOTH_MOTION_MOCK === '1' ||
    process.env.VIDEO_TOOL_MOCK === '1'
  )
}
