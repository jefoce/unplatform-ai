import { z } from 'zod'

import { RECORD_KINDS } from '../feed/grid-item'

/**
 * One generation demo mode replays without a provider call.
 * `result` is the fixture media file.
 */
export const DemoFixtureSchema = z.object({
  kind: z.enum(RECORD_KINDS),
  prompt: z.string().min(1),
  result: z.string().min(1),
})

export type DemoFixture = z.infer<typeof DemoFixtureSchema>

export const DemoFixturesSchema = z.array(DemoFixtureSchema)

export type DemoFixtures = z.infer<typeof DemoFixturesSchema>

/**
 * Fixtures demo mode seeds, in history order.
 */
export const DEMO_FIXTURES: DemoFixtures = []
