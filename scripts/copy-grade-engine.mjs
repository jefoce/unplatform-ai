#!/usr/bin/env node
import fs from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import { ROOT } from './lib/root.mjs'

export const GRADE_ENGINE_DIR = path.join(ROOT, 'src/server/tools/grade/engine')
export const GRADE_PUBLIC_DIR = path.join(ROOT, 'public/grade')

/**
 * Copies the Grade engine to public/, so the preview worker runs the same files as the render.
 * A test fails when the copy is out of date.
 */
export async function copyGradeEngine() {
  const names = await fs.readdir(GRADE_ENGINE_DIR)

  await fs.mkdir(GRADE_PUBLIC_DIR, { recursive: true })

  for (const name of names) {
    await fs.copyFile(path.join(GRADE_ENGINE_DIR, name), path.join(GRADE_PUBLIC_DIR, name))
  }

  return names.length
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(`[copy-grade-engine] copied ${await copyGradeEngine()} files to public/grade`)
}
