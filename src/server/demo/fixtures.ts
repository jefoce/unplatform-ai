import 'server-only'

import fs from 'node:fs'

import { isNil } from 'lodash-es'

import type { RecordKind } from '@/core/feed/grid-item'
import { isNonEmptyString } from '@/core/guards'
import {
  type DemoCustomEndpoint,
  type DemoFixtures,
  DemoFixturesSchema,
  type DemoGenerationMatch,
  type DemoMediaOutput,
  type DemoTimeline,
  type DemoTool,
  type DemoToolOptions,
  type DemoToolSource,
  type DemoUpload,
} from '@/core/schemas/demo-fixtures'
import type { SecretName } from '@/core/secret-names'
import type { ToolRole } from '@/core/tools/tool-types'

import { outputPath } from './demo-paths'

const ENV_PATH = process.env.DEMO_FIXTURES?.trim()

interface LoadedFixtures {
  fixtures: DemoFixtures
  files: Map<string, string>
}

/**
 * Parsed once at boot.
 * A set but broken file throws here, before a request runs.
 */
const loaded = loadIfSet()

function loadIfSet(): LoadedFixtures | null {
  if (!isNonEmptyString(ENV_PATH)) {
    return null
  }

  const raw = readJson(ENV_PATH)
  const parsed = DemoFixturesSchema.safeParse(raw)

  if (!parsed.success) {
    const [issue] = parsed.error.issues
    const where = issue?.path.join('.') ?? 'root'

    throw new Error(
      `[unplatform-ai] DEMO_FIXTURES ${ENV_PATH}: ${where}: ${issue?.message ?? 'invalid fixtures'}`,
    )
  }

  return { fixtures: parsed.data, files: outputFiles(parsed.data) }
}

function readJson(file: string): unknown {
  let text: string

  try {
    text = fs.readFileSync(file, 'utf8')
  } catch (error) {
    throw new Error(`[unplatform-ai] DEMO_FIXTURES ${file}: ${(error as Error).message}`)
  }

  try {
    return JSON.parse(text)
  } catch (error) {
    throw new Error(
      `[unplatform-ai] DEMO_FIXTURES ${file}: invalid JSON: ${(error as Error).message}`,
    )
  }
}

interface CollectParams {
  output: DemoMediaOutput
  field: string
  files: Map<string, string>
}

function collectMediaOutput(params: CollectParams): void {
  const { output, field, files } = params
  const paths = [...(output.images ?? [])]

  if (isNonEmptyString(output.video)) {
    paths.push(output.video)
  }

  if (isNonEmptyString(output.preview)) {
    paths.push(output.preview)
  }

  for (const [index, relative] of paths.entries()) {
    files.set(relative, outputPath({ relative, field: `${field}.${String(index)}` }))
  }
}

/**
 * Every media path in the file, validated once.
 * The map is keyed by the relative path from the fixture.
 */
function outputFiles(fixtures: DemoFixtures): Map<string, string> {
  const files = new Map<string, string>()

  for (const [index, generation] of fixtures.generations.entries()) {
    collectMediaOutput({
      output: generation.output,
      field: `generations.${String(index)}.output`,
      files,
    })
  }

  for (const [index, run] of fixtures.customEndpoint.runs.entries()) {
    collectMediaOutput({
      output: run.output,
      field: `customEndpoint.runs.${String(index)}.output`,
      files,
    })
  }

  for (const [index, tool] of fixtures.tools.entries()) {
    const field = `tools.${String(index)}`

    files.set(tool.output, outputPath({ relative: tool.output, field: `${field}.output` }))

    if (isNonEmptyString(tool.mask)) {
      files.set(tool.mask, outputPath({ relative: tool.mask, field: `${field}.mask` }))
    }
  }

  for (const [index, upload] of (fixtures.uploads ?? []).entries()) {
    files.set(
      upload.file,
      outputPath({ relative: upload.file, field: `uploads.${String(index)}.file` }),
    )
  }

  return files
}

/**
 * True when `DEMO_FIXTURES` named a file that parsed and validated.
 */
export function hasDemoFixtures(): boolean {
  return !isNil(loaded)
}

/**
 * The parsed fixtures, or null when `DEMO_FIXTURES` is unset.
 */
export function demoFixtures(): DemoFixtures | null {
  return loaded?.fixtures ?? null
}

/**
 * Absolute path of a validated output, or null when the file lists none.
 */
export function demoFilePath(relative: string): string | null {
  return loaded?.files.get(relative) ?? null
}

/**
 * Masked secret snapshot demo mode shows as present keys.
 */
export function demoSecretSnapshot(): Partial<Record<SecretName, string>> {
  return loaded?.fixtures.settings.secrets ?? {}
}

export interface DemoGenerationInput {
  kind: RecordKind
  presetId: string
  prompt: string
  fixtureId?: string
}

interface DemoGenerationEntry {
  match: DemoGenerationMatch
  output: DemoMediaOutput
  timeline: DemoTimeline
}

export interface MatchedGeneration {
  output: DemoMediaOutput
  timeline: DemoTimeline
}

function isMediaKind(kind: RecordKind, output: DemoMediaOutput): boolean {
  if (kind === 'image') {
    return !isNil(output.images)
  }

  return !isNil(output.video)
}

function presetMatches(fixturePresetId: string, presetId: string): boolean {
  return fixturePresetId === presetId || presetId.endsWith(`.${fixturePresetId}`)
}

function matchOf(match: DemoGenerationMatch, input: DemoGenerationInput): boolean {
  if ('fixtureId' in match) {
    return isNonEmptyString(input.fixtureId) && match.fixtureId === input.fixtureId
  }

  return presetMatches(match.presetId, input.presetId) && match.prompt === input.prompt.trim()
}

function generationEntries(fixtures: DemoFixtures): DemoGenerationEntry[] {
  return [
    ...fixtures.generations,
    ...fixtures.customEndpoint.runs.map((run) => {
      return { match: run.match, output: run.output, timeline: run.timeline }
    }),
  ]
}

/**
 * A fixture generation that matches a request.
 * Null means the current mock output is used.
 */
export function matchGeneration(input: DemoGenerationInput): MatchedGeneration | null {
  const fixtures = demoFixtures()

  if (isNil(fixtures)) {
    return null
  }

  const entry = generationEntries(fixtures).find((candidate) => {
    return isMediaKind(input.kind, candidate.output) && matchOf(candidate.match, input)
  })

  if (isNil(entry)) {
    return null
  }

  return { output: entry.output, timeline: entry.timeline }
}

export interface DemoToolSourceRef {
  recordId?: string
  versionId?: string
  uploadId?: string
}

export interface DemoToolInput {
  tool: ToolRole
  source: DemoToolSourceRef
  options?: DemoToolOptions
}

function sourceMatches(source: DemoToolSource, input: DemoToolInput): boolean {
  if ('uploadId' in source) {
    return source.uploadId === input.source.uploadId
  }

  if (source.recordId !== input.source.recordId) {
    return false
  }

  if (isNil(source.versionId)) {
    return true
  }

  return source.versionId === input.source.versionId
}

function optionsMatch(options: DemoToolOptions | undefined, input: DemoToolInput): boolean {
  if (isNil(options)) {
    return true
  }

  for (const [key, value] of Object.entries(options)) {
    if (input.options?.[key] !== value) {
      return false
    }
  }

  return true
}

/**
 * A fixture tool run that matches a tool record.
 * Null means the mock engine produces the output.
 */
export function matchTool(input: DemoToolInput): DemoTool | null {
  const fixtures = demoFixtures()

  if (isNil(fixtures)) {
    return null
  }

  return (
    fixtures.tools.find((entry) => {
      return (
        entry.tool === input.tool &&
        sourceMatches(entry.source, input) &&
        optionsMatch(entry.options, input)
      )
    }) ?? null
  )
}

/**
 * The one ComfyUI endpoint demo mode seeds.
 */
export function demoCustomEndpoint(): DemoCustomEndpoint | null {
  return demoFixtures()?.customEndpoint ?? null
}

/**
 * A fixture upload, or null.
 */
export function demoUpload(id: string): DemoUpload | null {
  return (
    demoFixtures()?.uploads?.find((upload) => {
      return upload.id === id
    }) ?? null
  )
}
