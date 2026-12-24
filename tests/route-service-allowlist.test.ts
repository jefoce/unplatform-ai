import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'
import { z } from 'zod'

const API_DIR = path.join(process.cwd(), 'src/app/api')

const ALLOWLIST = path.join(process.cwd(), 'docs', 'route-service-allowlist.json')

const RouteAllowlistSchema = z.record(z.string(), z.array(z.string()))

const SUBLAYER_IMPORT =
  /from ['"](?:@\/server|(?:\.\.\/)+server)\/((?:repos|fs|jobs|tools|providers|storage|remote|catalog|health|uploads|media)\/[^'"]+)['"]/g

/** Server sublayer modules one route imports, relative to src/server. */
function sublayerImports(file: string): string[] {
  const found = [...readFileSync(file, 'utf8').matchAll(SUBLAYER_IMPORT)].flatMap((match) => {
    return match[1] ?? []
  })

  return [...new Set(found)].sort()
}

function routeFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)

    if (entry.isDirectory()) {
      return routeFiles(full)
    }

    return entry.isFile() && entry.name === 'route.ts' ? [full] : []
  })
}

describe('route service allowlist', () => {
  it('lists exactly the sublayer imports each route already has', () => {
    const allowlist = RouteAllowlistSchema.parse(JSON.parse(readFileSync(ALLOWLIST, 'utf8')))

    const computed = Object.fromEntries(
      routeFiles(API_DIR).flatMap((file) => {
        const imports = sublayerImports(file)

        if (imports.length === 0) {
          return []
        }

        return [[path.relative(API_DIR, file).split(path.sep).join('/'), imports]]
      }),
    )

    // A new import belongs in a service. Remove a line here when a route stops using it.
    expect(computed).toEqual(allowlist)
  })
})
