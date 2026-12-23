import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'
import { z } from 'zod'

const API_DIR = path.join(process.cwd(), 'src/app/api')

const ALLOWLIST = path.join(process.cwd(), 'docs', 'route-service-allowlist.json')

const RouteAllowlistSchema = z.array(z.string())

const SERVER_SUBLAYER_IMPORT =
  /from ['"]@\/server\/(?:repos|fs|jobs|tools|providers|storage|remote|catalog|health|uploads|media)\//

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
  it('lists exactly the routes that import server sublayers directly', () => {
    const allowlist = RouteAllowlistSchema.parse(JSON.parse(readFileSync(ALLOWLIST, 'utf8')))

    const computed = routeFiles(API_DIR)
      .filter((file) => {
        return SERVER_SUBLAYER_IMPORT.test(readFileSync(file, 'utf8'))
      })
      .map((file) => {
        return path.relative(API_DIR, file).split(path.sep).join('/')
      })
      .sort()

    expect(new Set(allowlist).size, 'no duplicates').toBe(allowlist.length)

    expect(
      allowlist.filter((route) => {
        return !existsSync(path.join(API_DIR, route))
      }),
      'every listed route exists',
    ).toEqual([])

    expect([...allowlist].sort()).toEqual(computed)
  })
})
