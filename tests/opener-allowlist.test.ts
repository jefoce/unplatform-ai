import fs from 'node:fs'

import { isString } from 'lodash-es'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'

import { BUILTIN_MODELS } from '@/core/models/builtin-models'
import { modelLicense } from '@/core/models/model-schema'
import { CUSTOM_DESCRIPTOR } from '@/core/providers/custom'
import { PROVIDERS, STORAGE_PROVIDERS } from '@/core/providers/registry'
import { SOURCE_URL, WEBSITE_URL } from '@/features/updates/links'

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

function appLinks(): string[] {
  const providers = [...PROVIDERS, ...STORAGE_PROVIDERS, CUSTOM_DESCRIPTOR]

  const providerLinks = providers.flatMap((provider) => {
    return provider.links.map((link) => {
      return link.url
    })
  })

  return [
    SOURCE_URL,
    ...providerLinks,
    'https://github.com/jefoce/unplatform-ai/releases/tag/0.6.0',
  ]
}

describe('opener allowlist', () => {
  it('keeps the website link under the capability glob', () => {
    assertAllowed(WEBSITE_URL)
    expect(WEBSITE_URL).toBe('https://unplatform.app/#flows-title')
  })

  it('allows every built-in model license url', () => {
    for (const model of BUILTIN_MODELS) {
      assertAllowed(modelLicense(model.license, model.licenseUrl).url)
    }
  })

  it('allows every model license notice link', () => {
    for (const model of BUILTIN_MODELS) {
      for (const url of model.licenseNotice?.links ?? []) {
        assertAllowed(url)
      }
    }
  })

  it('allows every external app link', () => {
    for (const url of appLinks()) {
      assertAllowed(url)
    }
  })

  it('rejects a sibling unplatform-ai repository', () => {
    const sibling = 'https://github.com/jefoce/unplatform-ai-node-plans'

    for (const file of CAPABILITIES) {
      const isAllowed = openerAllowUrls(file).some((pattern) => {
        return globMatches(pattern, sibling)
      })

      expect(isAllowed, `${file} still allows ${sibling}`).toBe(false)
    }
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
