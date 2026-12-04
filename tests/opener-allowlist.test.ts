import fs from 'node:fs'

import { isString } from 'lodash-es'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'

import { WEBSITE_URL } from '@/features/updates/links'

const CAPABILITIES = ['src-tauri/capabilities/default.json', 'src-tauri/capability-remote.json']

const AllowEntrySchema = z.object({
  url: z.string().optional(),
  path: z.string().optional(),
})

const PermissionSchema = z.union([
  z.string(),
  z.object({
    identifier: z.string(),
    allow: z.array(AllowEntrySchema).optional(),
  }),
])

const CapabilitySchema = z.object({
  permissions: z.array(PermissionSchema),
})

const REGEX_SPECIAL = '$()*+.?[\\]^{|}'

/**
 * Rust glob 0.3 default options keep `*` and `?` matching the path separator.
 * The opener scope matches URLs with `glob::Pattern::matches`.
 */
function globMatches(pattern: string, value: string): boolean {
  let source = '^'

  for (const char of pattern) {
    if (char === '*') {
      source += '.*'
    } else if (char === '?') {
      source += '.'
    } else if (REGEX_SPECIAL.includes(char)) {
      source += `\\${char}`
    } else {
      source += char
    }
  }

  return new RegExp(`${source}$`, 'u').test(value)
}

function openerAllowUrls(file: string): string[] {
  const capability = CapabilitySchema.parse(JSON.parse(fs.readFileSync(file, 'utf8')))

  return capability.permissions.flatMap((permission) => {
    if (isString(permission) || permission.identifier !== 'opener:allow-open-url') {
      return []
    }

    return (permission.allow ?? []).flatMap((entry) => {
      return entry.url === undefined ? [] : [entry.url]
    })
  })
}

function assertAllowed(url: string): void {
  for (const file of CAPABILITIES) {
    const allow = openerAllowUrls(file)

    const isAllowed = allow.some((pattern) => {
      return globMatches(pattern, url)
    })

    expect(isAllowed, `${url} is not allowed by ${file}`).toBe(true)
  }
}

describe('opener allowlist', () => {
  it('keeps the website link under the capability glob', () => {
    assertAllowed(WEBSITE_URL)
    expect(WEBSITE_URL).toBe('https://unplatform.app/#flows-title')
  })

  it('matches slashes with the glob crate default', () => {
    expect(globMatches('https://unplatform.app/*', 'https://unplatform.app/#flows-title')).toBe(
      true,
    )

    expect(globMatches('https://unplatform.app/*', 'https://unplatform.app#flows-title')).toBe(
      false,
    )
  })
})
