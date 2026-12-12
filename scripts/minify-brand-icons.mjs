#!/usr/bin/env node
import { readdir, readFile, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'

const ICON_DIR = path.join(process.cwd(), 'public', 'brand-icons')
const FILE_MAX_BYTES = 4 * 1024
const TOTAL_MAX_BYTES = 30 * 1024

function removeUnusedDefs(svg) {
  return svg.replace(/<defs\b[^>]*>[\s\S]*?<\/defs>/gi, (block) => {
    const ids = [...block.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1])
    const rest = svg.replace(block, '')
    const isUsed = ids.some((id) => {
      return rest.includes(`url(#${id})`) || rest.includes(`href="#${id}"`)
    })

    return isUsed ? block : ''
  })
}

function minify(svg) {
  let out = svg.replace(/<\?xml[\s\S]*?\?>/gi, '')
  out = out.replace(/<!--[\s\S]*?-->/g, '')
  out = out.replace(/<metadata\b[\s\S]*?<\/metadata>/gi, '')
  out = out.replace(/<title\b[\s\S]*?<\/title>/gi, '')
  out = out.replace(/<desc\b[\s\S]*?<\/desc>/gi, '')
  out = removeUnusedDefs(out)
  out = out.replace(/\sid="[^"]*"/g, '')
  out = out.replace(/>\s+</g, '><')
  out = out.replace(/\s{2,}/g, ' ')
  return `${out.trim()}\n`
}

async function main() {
  let names = []

  try {
    names = await readdir(ICON_DIR)
  } catch {
    console.log(`No brand icon folder at ${ICON_DIR}. Nothing to do.`)
    return
  }

  const svgs = names.filter((name) => {
    return name.endsWith('.svg')
  })

  if (svgs.length === 0) {
    console.log(`No SVG files in ${ICON_DIR}. Add the brand icons first.`)
    return
  }

  let total = 0
  let overBudget = false

  for (const name of svgs) {
    const file = path.join(ICON_DIR, name)
    const original = await readFile(file, 'utf8')
    const minified = minify(original)

    if (minified !== original) {
      await writeFile(file, minified)
    }

    const size = (await stat(file)).size
    total += size

    if (size > FILE_MAX_BYTES) {
      overBudget = true
    }

    console.log(`${name} ${String(size)} B`)
  }

  console.log(`total ${String(total)} B`)

  if (overBudget || total > TOTAL_MAX_BYTES) {
    console.error(
      `Brand icon budget exceeded: each file must stay under ${String(FILE_MAX_BYTES)} B and all under ${String(TOTAL_MAX_BYTES)} B.`,
    )
    process.exitCode = 1
  }
}

await main()
